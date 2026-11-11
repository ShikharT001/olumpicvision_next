'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  getSportPositions,
  getSportCategories,
  formatCategoryLabel,
  getCategoryBadgeClass,
  getGenderBadge,
  formatGenderLabel,
  normalizeGender,
  normalizeCategory,
  getCategoryBasePrice,
} from '@/lib/sports-config';

// Position Normalization helper for CSV imports
const normalizeImportPosition = (val, defaultFallback = 'outside_hitter') => {
  if (!val) return defaultFallback;
  const v = String(val).toLowerCase().trim().replace(/[-\s]+/g, '_');
  if (v.includes('attack') || v.includes('spik') || v.includes('smash')) return 'outside_hitter';
  if (v.includes('sett') || v.includes('pass')) return 'setter';
  if (v.includes('lib') || v.includes('leb')) return 'libero';
  if (v.includes('block') || v.includes('center') || v.includes('mid')) return 'middle_blocker';
  if (v.includes('opp') || v.includes('right')) return 'opposite_hitter';
  if (v.includes('univ') || v.includes('all')) return 'universal';
  return v || defaultFallback;
};

// Formats position enum back to clean human-readable uppercase string for CSV exports
const formatPositionDisplay = (pos) => {
  if (!pos) return 'ATTACKER';
  const p = String(pos).toLowerCase();
  if (p.includes('outside') || p.includes('attack') || p.includes('spik')) return 'ATTACKER';
  if (p.includes('sett')) return 'SETTER';
  if (p.includes('lib')) return 'LIBERO';
  if (p.includes('block') || p.includes('center')) return 'MIDDLE BLOCKER';
  if (p.includes('opp')) return 'OPPOSITE HITTER';
  if (p.includes('univ') || p.includes('all')) return 'UNIVERSAL';
  return pos.replace(/_/g, ' ').toUpperCase();
};

// Safely escapes CSV cells with quotes and newlines
const escapeCsvCell = (val) => {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export default function PlayerPoolManager({ initialPlayers, isAdmin = false, tournament = null, tournamentId: propTournamentId }) {
  const activeTournamentId = propTournamentId || tournament?.id || tournament?.slug;
  const sportId = tournament?.sport_id || 'volleyball';
  const availablePositions = tournament?.sportConfig?.positions || getSportPositions(sportId);
  const availableCategories = tournament?.sportConfig?.categories || getSportCategories(sportId);

  const [players, setPlayers] = useState(initialPlayers || []);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState({ status: '', lot: '', position: '', category: '', gender: '', search: '' });
  const [editingPlayer, setEditingPlayer] = useState(null);
  const [editForm, setEditForm] = useState({
    playerno: '',
    base_price: '',
    lot_number: '',
    player_grade: '',
    photo_url: '',
    full_name: '',
    gender: 'male',
    playing_position: '',
    player_category: '',
    team_name: '',
    district: '',
    height_cm: '',
    weight_kg: '',
  });

  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importTab, setImportTab] = useState('csv'); // 'csv' or 'registrations'
  const [csvFileName, setCsvFileName] = useState('');
  const [csvPreview, setCsvPreview] = useState([]);
  const [csvError, setCsvError] = useState('');
  const [csvLoading, setCsvLoading] = useState(false);

  const [uploadingAddPhoto, setUploadingAddPhoto] = useState(false);
  const [uploadingEditPhoto, setUploadingEditPhoto] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState('');

  const [modalMessage, setModalMessage] = useState('');
  const [modalError, setModalError] = useState('');
  const [pendingHammerPlayer, setPendingHammerPlayer] = useState(null);
  const [podiumSuccessModal, setPodiumSuccessModal] = useState(null);
  const [playerRegisteredModal, setPlayerRegisteredModal] = useState(null);
  const [importSuccessModal, setImportSuccessModal] = useState(null);
  const [editSuccessModal, setEditSuccessModal] = useState(null);

  const defaultPos = availablePositions[0]?.value || 'outside_hitter';
  const defaultCat = availableCategories[0]?.value || 'palghar_open';

  const [addForm, setAddForm] = useState({
    playerno: '',
    full_name: '',
    photo_url: '',
    gender: 'male',
    playing_position: defaultPos,
    player_category: defaultCat,
    height_cm: '',
    weight_kg: '',
    team_name: '',
    district: tournament?.venue?.split(',')[1]?.trim() || 'Palghar',
    lot_number: 1,
    player_grade: 'Grade A',
    base_price: 3000,
  });

  const openAddModal = () => {
    setModalMessage('');
    setModalError('');
    setPhotoUploadError('');
    setShowAddModal(true);
  };

  const closeAddModal = () => {
    setModalMessage('');
    setModalError('');
    setPhotoUploadError('');
    setShowAddModal(false);
  };

  const openImportModal = () => {
    setCsvError('');
    setCsvPreview([]);
    setCsvFileName('');
    setShowImportModal(true);
  };

  const closeImportModal = () => {
    setCsvError('');
    setCsvPreview([]);
    setCsvFileName('');
    setShowImportModal(false);
  };

  // Direct Photo File Upload handler via /api/upload-document
  const handlePhotoFile = async (e, target = 'add') => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setPhotoUploadError('Please select a valid image file (JPG, PNG, WebP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setPhotoUploadError('Image size exceeds 5 MB limit.');
      return;
    }

    setPhotoUploadError('');
    if (target === 'add') setUploadingAddPhoto(true);
    else setUploadingEditPhoto(true);

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('label', 'auction-player-photo');

      const res = await fetch('/api/upload-document', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload image');

      if (target === 'add') {
        setAddForm((prev) => ({ ...prev, photo_url: data.url }));
      } else {
        setEditForm((prev) => ({ ...prev, photo_url: data.url }));
      }
    } catch (err) {
      setPhotoUploadError(err.message || 'Image upload failed. Please try again.');
    } finally {
      if (target === 'add') setUploadingAddPhoto(false);
      else setUploadingEditPhoto(false);
      e.target.value = '';
    }
  };

  // Parse CSV text for player import (Supports category-sectioned Excel/CSV and flat standard CSV)
  const parseCsvText = (text) => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      throw new Error('CSV file must have a header line and at least 1 player data row.');
    }

    const rows = [];
    let currentCategory = defaultCat;
    let currentGender = 'male';
    let currentLot = 1;
    let currentHeaderMap = null;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const cleanLine = rawLine.replace(/[,;]+$/, '').trim();
      if (!cleanLine) continue;

      // Detect section headers: e.g. "UNDER 14 BOY'S LIST,,,", "ICON LIST,,,", etc. (only 1 non-empty cell)
      const nonEmptyCols = rawLine.split(',').map((c) => c.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      if (nonEmptyCols.length === 1) {
        const lowerHeader = nonEmptyCols[0].toLowerCase();
        if (
          lowerHeader.includes('list') ||
          lowerHeader.includes('under') ||
          lowerHeader.includes('icon') ||
          lowerHeader.includes('open') ||
          lowerHeader.includes('category')
        ) {
          if (lowerHeader.includes('under 14') || lowerHeader.includes('u14') || lowerHeader.includes('u-14')) {
            currentCategory = 'u14';
            currentLot = 5;
          } else if (lowerHeader.includes('under 17') || lowerHeader.includes('u17') || lowerHeader.includes('u-17')) {
            currentCategory = 'u17';
            currentLot = 4;
          } else if (lowerHeader.includes('under 19') || lowerHeader.includes('u19') || lowerHeader.includes('u-19')) {
            currentCategory = 'u19';
            currentLot = 3;
          } else if (lowerHeader.includes('icon') || lowerHeader.includes('marquee')) {
            currentCategory = 'icon_player';
            currentLot = 1;
          } else if (lowerHeader.includes('open')) {
            currentCategory = 'open';
            currentLot = 2;
          }
          currentGender = lowerHeader.includes('girl') || lowerHeader.includes('women') || lowerHeader.includes('female') ? 'female' : 'male';
          currentHeaderMap = null; // Next row will supply the table column headers
          continue;
        }
      }

      const cols = rawLine.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
      const lowerCols = cols.map((c) => c.toLowerCase());
      const hasNameCol = lowerCols.some((c) => c.includes('name') || c.includes('student') || c === 'player');
      const hasPositionCol = lowerCols.some((c) => c.includes('position') || c.includes('pos'));
      const hasNoCol = lowerCols.some((c) => c === 'no' || c === 'no.' || c === 'sr.no' || c === 'sr no' || c === 'player no' || c === 'chest no' || c === 'player_number' || c === 'playerno');

      // Table Header row detection
      if (hasNameCol || (hasPositionCol && hasNoCol)) {
        currentHeaderMap = {
          noIdx: lowerCols.findIndex((c) => c === 'no' || c === 'no.' || c === 'sr.no' || c === 'sr no' || c === 'player no' || c === 'chest no' || c === 'player_number' || c === 'playerno'),
          nameIdx: lowerCols.findIndex((c) => c.includes('name') || c.includes('student') || c === 'player'),
          posIdx: lowerCols.findIndex((c) => c.includes('position') || c.includes('pos')),
          schoolIdx: lowerCols.findIndex((c) => c.includes('school') || c.includes('club') || c.includes('team')),
          genderIdx: lowerCols.findIndex((c) => c.includes('gender') || c === 'sex'),
          photoIdx: lowerCols.findIndex((c) => c.includes('photo') || c.includes('image') || c.includes('avatar') || c.includes('url')),
          catIdx: lowerCols.findIndex((c) => c.includes('category') || c === 'cat'),
          heightIdx: lowerCols.findIndex((c) => c.includes('height')),
          weightIdx: lowerCols.findIndex((c) => c.includes('weight')),
          levelIdx: lowerCols.findIndex((c) => c.includes('level') || c.includes('grade')),
          priceIdx: lowerCols.findIndex((c) => c.includes('price') || c.includes('base')),
          lotIdx: lowerCols.findIndex((c) => c.includes('lot')),
          districtIdx: lowerCols.findIndex((c) => c.includes('district') || c.includes('city')),
        };
        continue;
      }

      const h = currentHeaderMap || {
        noIdx: 0,
        nameIdx: 1,
        posIdx: 2,
        schoolIdx: 3,
        genderIdx: -1,
        photoIdx: -1,
        catIdx: -1,
        heightIdx: -1,
        weightIdx: -1,
        levelIdx: -1,
        priceIdx: -1,
        lotIdx: -1,
        districtIdx: -1,
      };

      const nameVal = h.nameIdx !== -1 && cols[h.nameIdx] ? cols[h.nameIdx].trim() : '';
      if (!nameVal) continue;

      // Extract NO column as Player Number
      const noVal = h.noIdx !== -1 && cols[h.noIdx] ? cols[h.noIdx].trim() : String(rows.length + 1);
      const parsedNo = !isNaN(Number(noVal)) && Number(noVal) > 0 ? Number(noVal) : (rows.length + 1);

      const posVal = h.posIdx !== -1 && cols[h.posIdx] ? cols[h.posIdx].trim() : defaultPos;
      const schoolVal = h.schoolIdx !== -1 && cols[h.schoolIdx] ? cols[h.schoolIdx].trim() : '';
      const genderVal = h.genderIdx !== -1 && cols[h.genderIdx] ? cols[h.genderIdx].trim() : currentGender;
      const photoVal = h.photoIdx !== -1 && cols[h.photoIdx] ? cols[h.photoIdx].trim() : '';
      const catVal = h.catIdx !== -1 && cols[h.catIdx] ? normalizeCategory(cols[h.catIdx]) : currentCategory;
      const heightVal = h.heightIdx !== -1 && cols[h.heightIdx] && !isNaN(Number(cols[h.heightIdx])) ? Number(cols[h.heightIdx]) : null;
      const weightVal = h.weightIdx !== -1 && cols[h.weightIdx] && !isNaN(Number(cols[h.weightIdx])) ? Number(cols[h.weightIdx]) : null;
      const levelVal = h.levelIdx !== -1 && cols[h.levelIdx] ? cols[h.levelIdx].trim() : 'Grade A';
      const lotVal = h.lotIdx !== -1 && cols[h.lotIdx] && !isNaN(Number(cols[h.lotIdx])) ? Number(cols[h.lotIdx]) : currentLot;
      const distVal = h.districtIdx !== -1 && cols[h.districtIdx] ? cols[h.districtIdx].trim() : (tournament?.venue?.split(',')[1]?.trim() || 'Palghar');

      const priceVal = h.priceIdx !== -1 && cols[h.priceIdx] && !isNaN(Number(cols[h.priceIdx])) && Number(cols[h.priceIdx]) > 0
        ? Number(cols[h.priceIdx])
        : getCategoryBasePrice(catVal);

      rows.push({
        playerno: parsedNo,
        player_number: parsedNo,
        chest_number: parsedNo,
        full_name: nameVal,
        playing_position: normalizeImportPosition(posVal, defaultPos),
        player_category: catVal,
        player_grade: levelVal,
        highest_level: levelVal,
        base_price: priceVal,
        lot_number: lotVal,
        photo_url: photoVal,
        gender: normalizeGender(genderVal),
        height_cm: heightVal,
        weight_kg: weightVal,
        team_name: schoolVal,
        district: distVal,
      });
    }

    if (rows.length === 0) {
      throw new Error('No valid player rows found in the CSV file. Please ensure there is a Name/Student column.');
    }

    return rows;
  };

  const handleCsvFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvError('');
    setCsvFileName(file.name);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result;
        if (typeof text !== 'string') return;
        const parsed = parseCsvText(text);
        setCsvPreview(parsed);
      } catch (err) {
        setCsvError(err.message || 'Failed to parse CSV file');
        setCsvPreview([]);
      }
    };
    reader.onerror = () => setCsvError('Failed to read file');
    reader.readAsText(file);
  };

  // Download Sample CSV template matching the categorized multi-section structure
  const downloadSampleCsv = () => {
    const sampleCsv = `UNDER 14 BOY'S LIST,,,,,,,,,,,
NO,NAME OF STUDENT,GENDER,POSITION,PHOTO URL,CATEGORY,HEIGHT CM,WEIGHT KG,LEVEL,SCHOOL/CLUB,BASE PRICE,STATUS
1,Sample U14 Junior,MALE,ATTACKER,,U14,165,55,TALUKA,Carmel School,300,queued
2,Sample U14 Setter,MALE,SETTER,,U14,162,50,TALUKA,Nextgen Academy,300,queued

UNDER 17 BOY'S LIST,,,,,,,,,,,
NO,NAME OF STUDENT,GENDER,POSITION,PHOTO URL,CATEGORY,HEIGHT CM,WEIGHT KG,LEVEL,SCHOOL/CLUB,BASE PRICE,STATUS
401,Sample U17 Spiker,MALE,ATTACKER,,U17,178,65,DISTRICT,National English School,500,queued
402,Sample U17 Setter,MALE,SETTER,,U17,172,60,DISTRICT,St. Joseph's,500,queued

UNDER 19 BOY'S LIST,,,,,,,,,,,
NO,NAME OF STUDENT,GENDER,POSITION,PHOTO URL,CATEGORY,HEIGHT CM,WEIGHT KG,LEVEL,SCHOOL/CLUB,BASE PRICE,STATUS
301,Sample U19 Attacker,MALE,ATTACKER,https://images.unsplash.com/photo-1500648767791-00dcc994a43e,U19,182,68,STATE,Thakur College,700,queued
302,Sample U19 Libero,MALE,LIBERO,,U19,170,58,STATE,Viva College,700,queued

ICON LIST,,,,,,,,,,,
NO,NAME OF STUDENT,GENDER,POSITION,PHOTO URL,CATEGORY,HEIGHT CM,WEIGHT KG,LEVEL,SCHOOL/CLUB,BASE PRICE,STATUS
1,Sample Star Icon 1,MALE,ATTACKER,https://images.unsplash.com/photo-1500648767791-00dcc994a43e,ICON,188,78,NATIONAL,Tarapur Club,2000,queued
2,Sample Star Icon 2,MALE,SETTER,,ICON,182,72,NATIONAL,Boisar Gymkhana,2000,queued

OPEN LIST,,,,,,,,,,,
NO,NAME OF STUDENT,GENDER,POSITION,PHOTO URL,CATEGORY,HEIGHT CM,WEIGHT KG,LEVEL,SCHOOL/CLUB,BASE PRICE,STATUS
101,Sample Senior Attacker,MALE,ATTACKER,,OPEN,180,72,STATE,Palghar Warriors,1000,queued
102,Sample Senior Blocker,MALE,MIDDLE_BLOCKER,,OPEN,192,82,STATE,Kelva Tigers,1000,queued
`;
    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(sampleCsv);
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    link.setAttribute('download', `${sportId}_players_template.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export current tournament players to multi-section CSV format matching the reference
  const exportPlayersToCsv = () => {
    if (!players || players.length === 0) {
      alert('No players in current pool to export.');
      return;
    }

    const sections = [
      { key: 'u14', title: "UNDER 14 BOY'S LIST" },
      { key: 'u17', title: "UNDER 17 BOY'S LIST" },
      { key: 'u19', title: "UNDER 19 BOY'S LIST" },
      { key: 'icon_player', title: "ICON LIST" },
      { key: 'open', title: "OPEN LIST" },
    ];

    const headerRow = 'NO,NAME OF STUDENT,GENDER,POSITION,PHOTO URL,CATEGORY,HEIGHT CM,WEIGHT KG,LEVEL,SCHOOL/CLUB,BASE PRICE,STATUS';
    const outputLines = [];

    // Group players into defined sections
    const coveredIds = new Set();
    for (const sec of sections) {
      const secPlayers = players.filter((p) => {
        const normCat = normalizeCategory(p.player_category);
        if (sec.key === 'open') {
          return normCat === 'open' || normCat === 'palghar_open' || (!normCat.startsWith('u') && normCat !== 'icon_player');
        }
        return normCat === sec.key;
      });

      if (secPlayers.length === 0) continue;

      secPlayers.forEach((p) => coveredIds.add(p.id));
      // Sort by playerno / chest_number ascending
      secPlayers.sort((a, b) => (Number(a.playerno ?? a.player_number ?? 0) || 0) - (Number(b.playerno ?? b.player_number ?? 0) || 0));

      outputLines.push(`${sec.title},,,,,,,,,,,`);
      outputLines.push(headerRow);

      for (const p of secPlayers) {
        const row = [
          escapeCsvCell(p.playerno ?? p.player_number ?? p.chest_number ?? ''),
          escapeCsvCell(p.full_name || ''),
          escapeCsvCell((p.gender || 'male').toUpperCase()),
          escapeCsvCell(formatPositionDisplay(p.playing_position)),
          escapeCsvCell(p.photo_url || ''),
          escapeCsvCell((p.player_category || sec.key).toUpperCase()),
          escapeCsvCell(p.height_cm || ''),
          escapeCsvCell(p.weight_kg || ''),
          escapeCsvCell(p.player_grade || p.highest_level || 'DISTRICT'),
          escapeCsvCell(p.team_name || p.school_club || ''),
          escapeCsvCell(p.base_price || getCategoryBasePrice(p.player_category)),
          escapeCsvCell(p.auction_status || 'queued'),
        ];
        outputLines.push(row.join(','));
      }
      outputLines.push(''); // blank line between sections
    }

    // Any remaining players not covered in default sections
    const remainingPlayers = players.filter((p) => !coveredIds.has(p.id));
    if (remainingPlayers.length > 0) {
      outputLines.push(`ADDITIONAL PLAYERS LIST,,,,,,,,,,,`);
      outputLines.push(headerRow);
      for (const p of remainingPlayers) {
        const row = [
          escapeCsvCell(p.playerno ?? p.player_number ?? p.chest_number ?? ''),
          escapeCsvCell(p.full_name || ''),
          escapeCsvCell((p.gender || 'male').toUpperCase()),
          escapeCsvCell(formatPositionDisplay(p.playing_position)),
          escapeCsvCell(p.photo_url || ''),
          escapeCsvCell(String(p.player_category || '').toUpperCase()),
          escapeCsvCell(p.height_cm || ''),
          escapeCsvCell(p.weight_kg || ''),
          escapeCsvCell(p.player_grade || p.highest_level || 'DISTRICT'),
          escapeCsvCell(p.team_name || p.school_club || ''),
          escapeCsvCell(p.base_price || getCategoryBasePrice(p.player_category)),
          escapeCsvCell(p.auction_status || 'queued'),
        ];
        outputLines.push(row.join(','));
      }
      outputLines.push('');
    }

    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(outputLines.join('\n'));
    const link = document.createElement('a');
    link.setAttribute('href', csvContent);
    const dateStr = new Date().toISOString().slice(0, 10);
    link.setAttribute('download', `${sportId}_players_roster_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExecuteBulkImport = async () => {
    if (!isAdmin) return;
    if (csvPreview.length === 0) return;
    setCsvLoading(true);
    setCsvError('');
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_import',
          tournamentId: activeTournamentId,
          data: { players: csvPreview },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bulk import failed');

      setShowImportModal(false);
      setImportSuccessModal({ count: data.importedCount });
      setMessage(`Successfully imported ${data.importedCount} player(s) into the auction pool.`);
      setCsvPreview([]);
      setCsvFileName('');
      fetchPlayers();
    } catch (err) {
      setCsvError(err.message);
    } finally {
      setCsvLoading(false);
    }
  };

  const fetchPlayers = useCallback(async () => {
    setLoading(true);
    try {
      const url = activeTournamentId
        ? `/api/auction/players?tournamentId=${encodeURIComponent(activeTournamentId)}`
        : '/api/auction/players';
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        setPlayers(json.players || []);
      }
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  }, [activeTournamentId]);

  const handleCreatePlayer = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    setModalMessage('');
    setModalError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', tournamentId: activeTournamentId, data: addForm }),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        throw new Error('Server returned an invalid response. Please verify admin privileges.');
      }
      if (!res.ok) throw new Error(data.error || 'Failed to create player');

      const savedName = addForm.full_name;
      const savedPrice = Number(addForm.base_price || 0).toLocaleString();
      const savedLot = addForm.lot_number || 1;
      const savedPos = addForm.playing_position;
      const savedCat = addForm.player_category;
      const savedGrade = addForm.player_grade;
      const savedPhoto = addForm.photo_url || '';

      // In-modal notification
      setModalMessage(`✓ Player "${savedName}" registered successfully with base price ₹${savedPrice} (Lot ${savedLot})!`);
      // Outer page notification
      setMessage(`Player "${savedName}" added to auction database.`);

      // Open Action Celebration Modal
      setPlayerRegisteredModal({
        name: savedName,
        position: savedPos,
        category: savedCat,
        basePrice: savedPrice,
        lot: savedLot,
        grade: savedGrade,
        photo_url: savedPhoto,
      });

      // Clear the add player form completely with dynamic defaults
      setAddForm({
        playerno: '',
        full_name: '',
        photo_url: '',
        playing_position: defaultPos,
        player_category: defaultCat,
        height_cm: '',
        weight_kg: '',
        team_name: '',
        district: tournament?.venue?.split(',')[1]?.trim() || 'Palghar',
        lot_number: 1,
        player_grade: 'Grade A',
        base_price: 3000,
      });

      // Refresh list
      fetchPlayers();
    } catch (err) {
      setModalError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRunRegistrationsImport = async () => {
    if (!isAdmin) return;
    setMessage('');
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import', tournamentId: activeTournamentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');

      const count = data.importedCount || 0;
      setShowImportModal(false);
      setImportSuccessModal({ count });
      setMessage(`Successfully imported ${count} verified player(s) into the auction pool.`);
      fetchPlayers();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const requestSendToHammer = (player) => {
    if (!isAdmin) return;
    setPendingHammerPlayer(player);
  };

  const executeSendToHammer = async (player) => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select', playerId: player.id, tournamentId: activeTournamentId }),
      });
      let data = {};
      try {
        data = await res.json();
      } catch {
        throw new Error('Server returned an invalid response. Please verify you are logged in as admin.');
      }
      if (!res.ok) throw new Error(data.error || 'Failed to set on hammer');

      setPendingHammerPlayer(null);
      setPodiumSuccessModal({ player });
      setMessage(`✓ ${player.full_name} is now on the auction podium.`);
      fetchPlayers();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const startEdit = (player) => {
    if (!isAdmin) return;
    setEditingPlayer(player);
    setEditForm({
      playerno: player.playerno !== undefined && player.playerno !== null ? player.playerno : '',
      base_price: player.base_price || 1000,
      lot_number: player.lot_number || 1,
      player_grade: player.player_grade || 'Grade A',
      photo_url: player.photo_url || '',
      full_name: player.full_name || '',
      gender: player.gender || 'male',
      playing_position: player.playing_position || defaultPos,
      player_category: player.player_category || defaultCat,
      team_name: player.team_name || '',
      district: player.district || '',
      height_cm: player.height_cm || '',
      weight_kg: player.weight_kg || '',
    });
  };

  const saveEdit = async () => {
    if (!isAdmin || !editingPlayer) return;
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update',
          playerId: editingPlayer.id,
          tournamentId: activeTournamentId,
          data: editForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');

      setEditSuccessModal({
        playerName: editingPlayer.full_name,
        basePrice: editForm.base_price,
        lot: editForm.lot_number,
      });
      setMessage(`Updated ${editingPlayer.full_name} details.`);
      setEditingPlayer(null);
      fetchPlayers();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeletePlayer = async (playerId, playerName) => {
    if (!isAdmin) return;
    if (!confirm(`Are you sure you want to remove ${playerName} from the auction pool?`)) return;
    try {
      const res = await fetch('/api/auction/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', playerId, tournamentId: activeTournamentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');

      setMessage(`Player "${playerName}" removed successfully.`);
      fetchPlayers();
    } catch (err) {
      setError(err.message);
    }
  };

  const filtered = players.filter((p) => {
    if (filter.status && p.auction_status !== filter.status) return false;
    if (filter.lot && p.lot_number !== Number(filter.lot)) return false;
    if (filter.position && p.playing_position !== filter.position) return false;
    if (filter.category && p.player_category !== filter.category) return false;
    if (filter.gender && normalizeGender(p.gender || 'male') !== normalizeGender(filter.gender)) return false;
    if (filter.search) {
      const term = filter.search.toLowerCase().replace('#', '').trim();
      return (
        p.full_name?.toLowerCase().includes(term) ||
        p.playing_position?.toLowerCase().includes(term) ||
        p.player_category?.toLowerCase().includes(term) ||
        p.team_name?.toLowerCase().includes(term) ||
        (p.playerno !== undefined && p.playerno !== null && String(p.playerno).includes(term))
      );
    }
    return true;
  });

  const totalCount = players.length;
  const queuedCount = players.filter((p) => p.auction_status === 'queued').length;
  const soldCount = players.filter((p) => p.auction_status === 'sold').length;
  const unsoldCount = players.filter((p) => p.auction_status === 'unsold').length;

  return (
    <div className="container-fluid px-3 px-md-4 py-4">
      {/* Notifications */}
      {message && (
        <div className="alert alert-success alert-dismissible fade show border-0 py-2 px-3 small d-flex align-items-center justify-content-between mb-3" role="alert">
          <span><strong>Success:</strong> {message}</span>
          <button type="button" className="btn-close py-2" onClick={() => setMessage('')} aria-label="Close"></button>
        </div>
      )}

      {error && (
        <div className="alert alert-danger alert-dismissible fade show border-0 py-2 px-3 small d-flex align-items-center justify-content-between mb-3" role="alert">
          <span><strong>Error:</strong> {error}</span>
          <button type="button" className="btn-close py-2" onClick={() => setError('')} aria-label="Close"></button>
        </div>
      )}

      {/* Header Bar */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-3 border-bottom border-secondary border-opacity-25 pb-3 mb-4">
        <div>
          <div className="d-flex align-items-center gap-2 mb-1">
            <span className="badge badge-cyan px-2.5 py-0.5 rounded-pill text-xs fw-extrabold text-uppercase">
              {tournament?.sportConfig?.icon || '🏆'} {tournament?.sport_name || 'Player Pool'}
            </span>
            {tournament && (
              <span className="badge bg-secondary bg-opacity-30 text-white-50 text-xs rounded-pill">
                {tournament.season_year || '2026/27'}
              </span>
            )}
          </div>
          <h2 className="h3 fw-extrabold text-white mb-0 tracking-tight">
            {tournament ? `${tournament.tournament_name} — Players` : 'Auction Player Pool & Lot Management'}
          </h2>
        </div>

        <div className="d-flex align-items-center gap-2">
          {isAdmin ? (
            <>
              <button
                type="button"
                className="btn btn-sm btn-primary rounded-pill px-3 py-1.5 fw-bold text-xs d-inline-flex align-items-center gap-1.5 shadow-sm"
                onClick={openAddModal}
              >
                <span>+ Add Player</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-info rounded-pill px-3 py-1.5 fw-bold text-xs d-inline-flex align-items-center gap-1.5"
                onClick={openImportModal}
                disabled={loading}
              >
                <span>📥 Import Players</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline-success rounded-pill px-3 py-1.5 fw-bold text-xs d-inline-flex align-items-center gap-1.5"
                onClick={exportPlayersToCsv}
                disabled={loading || players.length === 0}
                title="Export players in category-sectioned Excel/CSV format with Player No."
              >
                <span>📤 Export Players (CSV)</span>
              </button>
              <Link
                href={activeTournamentId ? `/auction/t/${activeTournamentId}/admin` : '/auction/admin'}
                className="btn btn-sm btn-outline-light rounded-pill px-3 py-1.5 fw-bold text-xs"
              >
                Open Live Desk ↗
              </Link>
            </>
          ) : (
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-success rounded-pill px-3 py-1.5 fw-bold text-xs d-inline-flex align-items-center gap-1.5"
                onClick={exportPlayersToCsv}
                disabled={players.length === 0}
                title="Download full player list in categorized format"
              >
                <span>📤 Export Roster (CSV)</span>
              </button>
              <span className="badge bg-secondary bg-opacity-35 text-white px-3 py-1.5 rounded-pill text-xs fw-semibold">
                👁️ View-Only Registered Player Roster
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Non-IT Friendly Setup Guide Banner */}
      <div className="auction-card p-3 mb-4 border border-indigo border-opacity-30 d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-sm" style={{ background: 'linear-gradient(90deg, rgba(99, 102, 241, 0.1) 0%, rgba(15, 23, 42, 0.95) 100%)' }}>
        <div className="d-flex align-items-center gap-3">
          <span className="fs-3">📋</span>
          <div>
            <div className="d-flex align-items-center gap-2">
              <span className="badge bg-indigo text-white rounded-pill px-2 py-0.5 text-xs fw-bold" style={{ backgroundColor: '#6366f1' }}>Step 2 of 5</span>
              <strong className="text-white small">Register Players, Assign Chest Numbers &amp; Base Prices</strong>
            </div>
            <p className="text-white-50 small mb-0 mt-0.5">
              Add players individually or click <strong>&quot;📥 Import Players&quot;</strong> to upload an Excel/CSV file. When ready, go to <strong>Step 3: Live Auction Desk</strong> to start the live bidding!
            </p>
          </div>
        </div>
        <div className="d-flex align-items-center gap-2 ms-auto">
          <Link
            href={activeTournamentId ? `/auction/t/${activeTournamentId}/admin` : '/auction/admin'}
            className="btn btn-sm btn-warning text-dark rounded-pill px-3 py-1.5 text-xs fw-black d-inline-flex align-items-center gap-1 shadow-sm"
          >
            <span>Launch 3. Live Auction Desk ➔</span>
          </Link>
        </div>
      </div>

      {/* Overview Stats */}
      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <div className="auction-card stat-card-cyan p-3 text-center">
            <span className="text-white-50 text-xs d-block fw-bold text-uppercase" style={{ letterSpacing: '0.04em' }}>Total Pool</span>
            <strong className="fs-4 fw-black text-white">{totalCount}</strong>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="auction-card stat-card-gold p-3 text-center">
            <span className="text-white-50 text-xs d-block fw-bold text-uppercase" style={{ letterSpacing: '0.04em' }}>Queued / Ready</span>
            <strong className="fs-4 fw-black text-warning font-monospace">{queuedCount}</strong>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="auction-card stat-card-emerald p-3 text-center">
            <span className="text-white-50 text-xs d-block fw-bold text-uppercase" style={{ letterSpacing: '0.04em' }}>Players Sold</span>
            <strong className="fs-4 fw-black text-success font-monospace">{soldCount}</strong>
          </div>
        </div>
        <div className="col-6 col-md-3">
          <div className="auction-card p-3 text-center" style={{ borderTop: '3px solid #ef4444' }}>
            <span className="text-white-50 text-xs d-block fw-bold text-uppercase" style={{ letterSpacing: '0.04em' }}>Unsold (Round 2)</span>
            <strong className="fs-4 fw-black text-danger font-monospace">{unsoldCount}</strong>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="auction-card p-3 mb-4">
        <div className="row g-2 align-items-center">
          <div className="col-12 col-sm-3 col-md-3">
            <input
              type="text"
              className="form-control form-control-sm bg-dark text-white border-secondary"
              placeholder="Search player name, position, club..."
              value={filter.search}
              onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))}
            />
          </div>
          <div className="col-6 col-sm-3 col-md-2">
            <select
              className="form-select form-select-sm bg-dark text-white border-secondary"
              value={filter.gender}
              onChange={(e) => setFilter((prev) => ({ ...prev, gender: e.target.value }))}
            >
              <option value="">All Genders (M/F)</option>
              <option value="male">♂ Male Players</option>
              <option value="female">♀ Female Players</option>
            </select>
          </div>
          <div className="col-6 col-sm-3 col-md-2">
            <select
              className="form-select form-select-sm bg-dark text-white border-secondary"
              value={filter.status}
              onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}
            >
              <option value="">All Statuses</option>
              <option value="queued">Queued</option>
              <option value="on_hammer">On Hammer</option>
              <option value="sold">Sold</option>
              <option value="unsold">Unsold</option>
            </select>
          </div>
          <div className="col-6 col-sm-3 col-md-1">
            <select
              className="form-select form-select-sm bg-dark text-white border-secondary"
              value={filter.lot}
              onChange={(e) => setFilter((prev) => ({ ...prev, lot: e.target.value }))}
            >
              <option value="">All Lots</option>
              <option value="1">Lot 1</option>
              <option value="2">Lot 2</option>
              <option value="3">Lot 3</option>
            </select>
          </div>
          <div className="col-6 col-sm-3 col-md-2">
            <select
              className="form-select form-select-sm bg-dark text-white border-secondary"
              value={filter.category}
              onChange={(e) => setFilter((prev) => ({ ...prev, category: e.target.value }))}
            >
              <option value="">All Categories</option>
              {availableCategories.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-6 col-sm-3 col-md-2">
            <select
              className="form-select form-select-sm bg-dark text-white border-secondary"
              value={filter.position}
              onChange={(e) => setFilter((prev) => ({ ...prev, position: e.target.value }))}
            >
              <option value="">All Positions</option>
              {availablePositions.map((pos) => (
                <option key={pos.value} value={pos.value}>
                  {pos.label}
                </option>
              ))}
            </select>
          </div>
          <div className="col-12 col-sm-3 col-md-1 text-end">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1 text-xs w-100"
              onClick={() => setFilter({ status: '', lot: '', position: '', category: '', gender: '', search: '' })}
            >
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      {/* Players Table */}
      <div className="auction-card overflow-hidden">
        <div className="table-responsive">
          <table className="table table-dark table-hover mb-0 align-middle small">
            <thead className="table-dark text-white-50 text-uppercase text-xs border-secondary border-opacity-25">
              <tr>
                <th scope="col" style={{ width: 60 }}>#</th>
                <th scope="col" style={{ width: 110 }} className="text-center text-warning">Player No.</th>
                <th scope="col">Player Details</th>
                <th scope="col">Position & Height</th>
                <th scope="col">Grade & Category</th>
                <th scope="col">Lot</th>
                <th scope="col">Base Price</th>
                <th scope="col">Status</th>
                {isAdmin && <th scope="col" className="text-end">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 9 : 8} className="text-center py-4 text-white-50">
                    No players found matching your criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((player, idx) => (
                  <tr
                    key={player.id}
                    className={`border-secondary border-opacity-20 ${
                      player.auction_status === 'unsold' ? 'player-row-unsold' : ''
                    }`}
                  >
                    <td className="text-white-50 font-monospace">{idx + 1}</td>
                    <td className="text-center">
                      <span className="badge bg-warning text-dark font-monospace fw-black px-2.5 py-1 rounded-pill shadow-sm" style={{ fontSize: '0.85rem' }}>
                        #{player.playerno ?? player.player_number ?? player.chest_number ?? '—'}
                      </span>
                    </td>
                    <td>
                      <div className="d-flex align-items-center gap-2.5">
                        <div className="rounded-circle overflow-hidden bg-dark d-flex align-items-center justify-content-center border border-secondary border-opacity-40" style={{ width: 40, height: 40, flexShrink: 0 }}>
                          {player.photo_url ? (
                            <img src={player.photo_url} alt={player.full_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <span>{tournament?.sportConfig?.icon || '🏆'}</span>
                          )}
                        </div>
                        <div>
                          <strong className="text-white d-block">{player.full_name}</strong>
                          <span className="text-white-50 text-xs">{player.team_name || 'Individual'} • {player.district || 'Palghar'}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="text-capitalize text-white fw-semibold d-block">
                        {player.playing_position?.replace('_', ' ')}
                      </span>
                      <span className="text-white-50 text-xs">
                        {player.height_cm ? `${player.height_cm} cm` : '—'}
                      </span>
                    </td>
                    <td>
                      <div className="d-flex flex-wrap align-items-center gap-1 mb-1">
                        <span className={`badge px-2 py-0.5 rounded-pill text-xs fw-bold ${getCategoryBadgeClass(player.player_category)}`}>
                          {formatCategoryLabel(player.player_category)}
                        </span>
                        <span className={`badge px-1.5 py-0.5 rounded-pill text-xs fw-bold ${getGenderBadge(player.gender).badgeClass}`}>
                          {getGenderBadge(player.gender).shortLabel}
                        </span>
                      </div>
                      <span className="text-white-50 d-block text-xs">
                        {player.player_grade || 'Grade A'}
                      </span>
                    </td>
                    <td>
                      <span className="badge bg-secondary bg-opacity-25 text-light px-2 py-1 rounded-pill">
                        Lot #{player.lot_number || 1}
                      </span>
                    </td>
                    <td>
                      <strong className="text-warning font-monospace">
                        ₹{Number(player.base_price || 1000).toLocaleString()}
                      </strong>
                    </td>
                    <td>
                      {player.auction_status === 'sold' && (
                        <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-pill text-xs">
                          SOLD (₹{Number(player.sold_price || 0).toLocaleString()})
                        </span>
                      )}
                      {player.auction_status === 'on_hammer' && (
                        <span className="badge bg-danger text-white rounded-pill px-2 py-1 text-xs fw-bold animate-pulse">
                          ● ON HAMMER
                        </span>
                      )}
                      {player.auction_status === 'queued' && (
                        <span className="badge bg-info-subtle text-info border border-info-subtle px-2 py-1 rounded-pill text-xs">
                          QUEUED
                        </span>
                      )}
                      {player.auction_status === 'unsold' && (
                        <span className="badge bg-danger bg-opacity-20 text-danger border border-danger border-opacity-40 px-2.5 py-1 rounded-pill text-xs fw-bold font-monospace">
                          🛑 UNSOLD
                        </span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="text-end">
                        <div className="d-inline-flex align-items-center gap-1.5">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary rounded-pill px-2 py-0.5 text-xs"
                            onClick={() => startEdit(player)}
                          >
                            ✏️ Edit
                          </button>
                          {player.auction_status !== 'sold' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary rounded-pill px-2.5 py-0.5 text-xs fw-bold"
                              onClick={() => requestSendToHammer(player)}
                            >
                              To Podium →
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger rounded-pill px-2 py-0.5 text-xs"
                            onClick={() => handleDeletePlayer(player.id, player.full_name)}
                            title="Remove player"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EDIT MODAL */}
      {isAdmin && editingPlayer && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content auction-card border-secondary border-opacity-30 text-white shadow-2xl">
              <div className="modal-header border-bottom border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge badge-gold px-2 py-0.5 rounded-pill text-xs">
                    EDIT
                  </span>
                  <h5 className="modal-title fw-bold text-white mb-0 fs-6">
                    Edit Player: {editingPlayer.full_name}
                  </h5>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setEditingPlayer(null)}
                  aria-label="Close"
                ></button>
              </div>

              <div className="modal-body p-4 vstack gap-3 auction-scroll-area">
                {/* Photo Upload & Preview */}
                <div>
                  <label className="form-label text-light small fw-bold mb-1.5 d-flex align-items-center justify-content-between">
                    <span>Player Photo</span>
                    <span className="text-secondary text-xs">JPG, PNG, WEBP</span>
                  </label>
                  <div className="d-flex align-items-center gap-3 p-2.5 rounded-3 bg-dark border border-secondary border-opacity-30">
                    <div className="player-photo-preview" style={{ width: 68, height: 68 }}>
                      {editForm.photo_url ? (
                        <img src={editForm.photo_url} alt={editingPlayer.full_name} />
                      ) : (
                        <div className="w-100 h-100 d-flex align-items-center justify-content-center text-secondary fs-3">
                          {tournament?.sportConfig?.icon || '🏆'}
                        </div>
                      )}
                    </div>
                    <div className="flex-grow-1">
                      <div className="d-flex align-items-center gap-2 mb-1.5">
                        <label className="btn btn-xs btn-outline-info rounded-pill px-3 py-1 text-xs mb-0 cursor-pointer">
                          {uploadingEditPhoto ? 'Uploading...' : (editForm.photo_url ? 'Change Photo' : 'Upload Photo')}
                          <input
                            type="file"
                            accept="image/*"
                            className="d-none"
                            disabled={uploadingEditPhoto}
                            onChange={(e) => handlePhotoFile(e, 'edit')}
                          />
                        </label>
                        {editForm.photo_url && (
                          <button
                            type="button"
                            className="btn btn-xs btn-outline-danger rounded-pill px-2.5 py-1 text-xs"
                            onClick={() => setEditForm((prev) => ({ ...prev, photo_url: '' }))}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                      <input
                        type="url"
                        className="form-control form-control-sm bg-dark text-white border-secondary border-opacity-30 text-xs"
                        placeholder="Or enter direct photo URL"
                        value={editForm.photo_url || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, photo_url: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="row g-2">
                  <div className="col-4">
                    <label className="form-label text-warning small fw-bold mb-1">Player No. / #NO</label>
                    <div className="input-group">
                      <span className="input-group-text bg-dark text-warning border-secondary border-opacity-30 fw-bold">#</span>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 1"
                        value={editForm.playerno !== undefined && editForm.playerno !== null ? editForm.playerno : ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, playerno: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="col-8">
                    <label className="form-label text-light small fw-bold mb-1">Full Name</label>
                    <input
                      type="text"
                      className="form-control"
                      value={editForm.full_name}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, full_name: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="row g-2">
                  <div className="col-4">
                    <label className="form-label text-light small fw-bold mb-1">Gender</label>
                    <select
                      className="form-select"
                      value={editForm.gender || 'male'}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, gender: e.target.value }))}
                    >
                      <option value="male">♂ Male</option>
                      <option value="female">♀ Female</option>
                    </select>
                  </div>
                  <div className="col-4">
                    <label className="form-label text-light small fw-bold mb-1">Playing Position</label>
                    <select
                      className="form-select"
                      value={editForm.playing_position}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, playing_position: e.target.value }))}
                    >
                      {availablePositions.map((pos) => (
                        <option key={pos.value} value={pos.value}>
                          {pos.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-4">
                    <label className="form-label text-light small fw-bold mb-1">Category</label>
                    <select
                      className="form-select"
                      value={editForm.player_category}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, player_category: e.target.value }))}
                    >
                      {availableCategories.map((cat) => (
                        <option key={cat.value} value={cat.value}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="row g-2">
                  <div className="col-6">
                    <label className="form-label text-light small fw-bold mb-1">Base Price (₹)</label>
                    <div className="input-group">
                      <span className="input-group-text bg-dark text-warning border-secondary border-opacity-30 fw-bold">₹</span>
                      <input
                        type="number"
                        step="500"
                        className="form-control font-monospace fw-bold"
                        value={editForm.base_price}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, base_price: Number(e.target.value) }))}
                      />
                    </div>
                  </div>

                  <div className="col-6">
                    <label className="form-label text-light small fw-bold mb-1">Auction Lot Assignment</label>
                    <select
                      className="form-select"
                      value={editForm.lot_number}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, lot_number: Number(e.target.value) }))}
                    >
                      <option value="1">Lot 1: Icon Players</option>
                      <option value="2">Lot 2: Open Category</option>
                      <option value="3">Lot 3: Youth Categories</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="form-label text-light small fw-bold mb-1">Player Grade Tier</label>
                  <select
                    className="form-select"
                    value={editForm.player_grade}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, player_grade: e.target.value }))}
                  >
                    <option value="Icon">Icon Player</option>
                    <option value="Grade A">Grade A</option>
                    <option value="Grade B">Grade B</option>
                    <option value="Grade C">Grade C</option>
                  </select>
                </div>
              </div>

              <div className="modal-footer border-top border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                  onClick={() => setEditingPlayer(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary rounded-pill px-4 py-1.5 fw-bold text-xs shadow"
                  onClick={saveEdit}
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ADD PLAYER MODAL */}
      {isAdmin && showAddModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered">
            <div className="modal-content auction-card border-secondary border-opacity-30 text-white shadow-2xl">
              <form onSubmit={handleCreatePlayer}>
                <div className="modal-header border-bottom border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge badge-cyan px-2 py-0.5 rounded-pill text-xs">
                      NEW PLAYER
                    </span>
                    <h5 className="modal-title fw-bold text-white mb-0 fs-6">
                      Add Player to Auction Pool
                    </h5>
                  </div>
                  <button
                    type="button"
                    className="btn-close btn-close-white"
                    onClick={closeAddModal}
                    aria-label="Close"
                  ></button>
                </div>

                <div className="modal-body p-4 vstack gap-3 auction-scroll-area">
                  {/* In-modal Save Notification Banner */}
                  {modalMessage && (
                    <div className="alert alert-success border-0 bg-success bg-opacity-20 text-success d-flex align-items-center justify-content-between py-2.5 px-3 rounded-3 small shadow-sm mb-1" role="alert">
                      <div className="d-flex align-items-center gap-2">
                        <span className="fs-5">🎉</span>
                        <strong className="text-white small">{modalMessage}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn-close btn-close-white ms-2"
                        onClick={() => setModalMessage('')}
                        aria-label="Close"
                      ></button>
                    </div>
                  )}

                  {modalError && (
                    <div className="alert alert-danger border-0 bg-danger bg-opacity-20 text-danger d-flex align-items-center justify-content-between py-2.5 px-3 rounded-3 small shadow-sm mb-1" role="alert">
                      <div className="d-flex align-items-center gap-2">
                        <span className="fs-5">⚠️</span>
                        <strong className="text-white small">{modalError}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn-close btn-close-white ms-2"
                        onClick={() => setModalError('')}
                        aria-label="Close"
                      ></button>
                    </div>
                  )}

                  {/* Player Photo Upload */}
                  <div>
                    <label className="form-label text-light small fw-bold mb-1.5 d-flex align-items-center justify-content-between">
                      <span>Player Profile Photo</span>
                      <span className="text-secondary text-xs">JPG, PNG, WEBP (Max 5MB)</span>
                    </label>

                    {addForm.photo_url ? (
                      <div className="d-flex align-items-center gap-3 p-2.5 rounded-3 bg-dark border border-secondary border-opacity-30">
                        <div className="player-photo-preview" style={{ width: 68, height: 68 }}>
                          <img src={addForm.photo_url} alt="Uploaded Player Photo" />
                        </div>
                        <div className="flex-grow-1">
                          <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-0.5 rounded-pill text-xs fw-bold mb-1.5 d-inline-block">
                            ✓ Photo Attached
                          </span>
                          <div className="d-flex align-items-center gap-2">
                            <label className="btn btn-xs btn-outline-info rounded-pill px-2.5 py-1 text-xs mb-0 cursor-pointer">
                              {uploadingAddPhoto ? 'Uploading...' : 'Change Photo'}
                              <input
                                type="file"
                                accept="image/*"
                                className="d-none"
                                disabled={uploadingAddPhoto}
                                onChange={(e) => handlePhotoFile(e, 'add')}
                              />
                            </label>
                            <button
                              type="button"
                              className="btn btn-xs btn-outline-danger rounded-pill px-2.5 py-1 text-xs"
                              onClick={() => setAddForm((prev) => ({ ...prev, photo_url: '' }))}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="player-photo-dropzone d-block mb-1.5 cursor-pointer">
                          <input
                            type="file"
                            accept="image/*"
                            className="d-none"
                            disabled={uploadingAddPhoto}
                            onChange={(e) => handlePhotoFile(e, 'add')}
                          />
                          {uploadingAddPhoto ? (
                            <div className="py-2 text-info">
                              <div className="spinner-border spinner-border-sm text-info me-2" role="status"></div>
                              <span className="small fw-semibold">Uploading player photo...</span>
                            </div>
                          ) : (
                            <div className="py-1">
                              <div className="fs-3 mb-1">📸</div>
                              <div className="small fw-bold text-white mb-0.5">Click or drag &amp; drop to upload player photo</div>
                              <span className="text-secondary text-xs">High-resolution headshots appear on stage &amp; console</span>
                            </div>
                          )}
                        </label>
                        <div className="input-group input-group-sm">
                          <span className="input-group-text bg-dark text-secondary border-secondary border-opacity-30 text-xs">Or URL</span>
                          <input
                            type="url"
                            className="form-control form-control-sm bg-dark text-white border-secondary border-opacity-30 text-xs"
                            placeholder="https://example.com/photo.jpg"
                            value={addForm.photo_url || ''}
                            onChange={(e) => setAddForm((prev) => ({ ...prev, photo_url: e.target.value }))}
                          />
                        </div>
                      </div>
                    )}
                    {photoUploadError && (
                      <div className="text-danger small mt-1 text-xs">{photoUploadError}</div>
                    )}
                  </div>

                  <div className="row g-2">
                    <div className="col-4">
                      <label className="form-label text-warning small fw-bold mb-1">Player No. / #NO</label>
                      <div className="input-group">
                        <span className="input-group-text bg-dark text-warning border-secondary border-opacity-30 fw-bold">#</span>
                        <input
                          type="number"
                          className="form-control"
                          placeholder="e.g. 1"
                          value={addForm.playerno || ''}
                          onChange={(e) => setAddForm((prev) => ({ ...prev, playerno: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="col-8">
                      <label className="form-label text-light small fw-bold mb-1">
                        Full Name <span className="text-danger">*</span>
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Ramesh Kumar Patil"
                        required
                        value={addForm.full_name}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, full_name: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="row g-2">
                    <div className="col-4">
                      <label className="form-label text-light small fw-bold mb-1">Gender</label>
                      <select
                        className="form-select"
                        value={addForm.gender || 'male'}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, gender: e.target.value }))}
                      >
                        <option value="male">♂ Male</option>
                        <option value="female">♀ Female</option>
                      </select>
                    </div>
                    <div className="col-4">
                      <label className="form-label text-light small fw-bold mb-1">Playing Position</label>
                      <select
                        className="form-select"
                        value={addForm.playing_position}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, playing_position: e.target.value }))}
                      >
                        {availablePositions.map((pos) => (
                          <option key={pos.value} value={pos.value}>
                            {pos.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-4">
                      <label className="form-label text-light small fw-bold mb-1">Category</label>
                      <select
                        className="form-select"
                        value={addForm.player_category}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, player_category: e.target.value }))}
                      >
                        {availableCategories.map((cat) => (
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="row g-2">
                    <div className="col-6">
                      <label className="form-label text-light small fw-bold mb-1">Height (cm)</label>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 182"
                        value={addForm.height_cm}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, height_cm: e.target.value }))}
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label text-light small fw-bold mb-1">Weight (kg)</label>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="e.g. 74"
                        value={addForm.weight_kg}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, weight_kg: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="row g-2">
                    <div className="col-6">
                      <label className="form-label text-light small fw-bold mb-1">Club / School</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. Palghar Spikers Club"
                        value={addForm.team_name}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, team_name: e.target.value }))}
                      />
                    </div>
                    <div className="col-6">
                      <label className="form-label text-light small fw-bold mb-1">District</label>
                      <input
                        type="text"
                        className="form-control"
                        value={addForm.district}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, district: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="row g-2">
                    <div className="col-6">
                      <label className="form-label text-light small fw-bold mb-1">Lot Assignment</label>
                      <select
                        className="form-select"
                        value={addForm.lot_number}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, lot_number: Number(e.target.value) }))}
                      >
                        <option value="1">Lot 1: Icon Players</option>
                        <option value="2">Lot 2: Open Category</option>
                        <option value="3">Lot 3: Youth Categories</option>
                      </select>
                    </div>
                    <div className="col-6">
                      <label className="form-label text-light small fw-bold mb-1">Grade Tier</label>
                      <select
                        className="form-select"
                        value={addForm.player_grade}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, player_grade: e.target.value }))}
                      >
                        <option value="Icon">Icon</option>
                        <option value="Grade A">Grade A</option>
                        <option value="Grade B">Grade B</option>
                        <option value="Grade C">Grade C</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="form-label text-light small fw-bold mb-1">
                      Base Price (₹) <span className="text-danger">*</span>
                    </label>
                    <div className="input-group">
                      <span className="input-group-text bg-dark text-warning border-secondary border-opacity-30 fw-bold">₹</span>
                      <input
                        type="number"
                        step="500"
                        min="500"
                        className="form-control font-monospace fw-bold"
                        required
                        value={addForm.base_price}
                        onChange={(e) => setAddForm((prev) => ({ ...prev, base_price: Number(e.target.value) }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="modal-footer border-top border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                    onClick={closeAddModal}
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="btn btn-sm btn-primary rounded-pill px-4 py-1.5 fw-bold text-xs shadow"
                    disabled={loading || !addForm.full_name}
                  >
                    {loading ? 'Saving Player...' : '+ Save Player to Pool'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* IMPORT PLAYERS MODAL (CSV & DATA IMPORT) */}
      {isAdmin && showImportModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-lg modal-dialog-centered">
            <div className="modal-content auction-card border-secondary border-opacity-30 text-white shadow-2xl">
              <div className="modal-header border-bottom border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge badge-cyan px-2 py-0.5 rounded-pill text-xs">
                    DATA IMPORT
                  </span>
                  <h5 className="modal-title fw-bold text-white mb-0 fs-6">
                    Import Players &amp; Photos ({tournament?.sport_name || 'Tournament'})
                  </h5>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={closeImportModal}
                  aria-label="Close"
                ></button>
              </div>

              {/* Import Tabs */}
              <div className="px-4 pt-3 border-bottom border-secondary border-opacity-20 d-flex gap-2">
                <button
                  type="button"
                  className={`import-tab-btn ${importTab === 'csv' ? 'active' : ''}`}
                  onClick={() => setImportTab('csv')}
                >
                  📊 CSV / Spreadsheet Import (with Photos)
                </button>
                <button
                  type="button"
                  className={`import-tab-btn ${importTab === 'registrations' ? 'active' : ''}`}
                  onClick={() => setImportTab('registrations')}
                >
                  🏅 Verified Registrations
                </button>
              </div>

              <div className="modal-body p-4 vstack gap-3 auction-scroll-area">
                {importTab === 'csv' ? (
                  <>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 p-3 rounded-3 bg-dark bg-opacity-60 border border-secondary border-opacity-25">
                      <div>
                        <h6 className="fw-bold text-white mb-0.5">Bulk Upload CSV with Photo URLs</h6>
                        <p className="text-secondary small mb-0 text-xs">
                          Upload a spreadsheet containing names, positions, base prices, lots, and photo URLs.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-xs btn-outline-warning rounded-pill px-3 py-1.5 fw-bold text-xs"
                        onClick={downloadSampleCsv}
                      >
                        ⬇ Download Sample CSV Template
                      </button>
                    </div>

                    {csvError && (
                      <div className="alert alert-danger border-0 py-2 px-3 small d-flex align-items-center justify-content-between mb-0" role="alert">
                        <span><strong>Error:</strong> {csvError}</span>
                        <button type="button" className="btn-close py-1" onClick={() => setCsvError('')} aria-label="Close"></button>
                      </div>
                    )}

                    {/* Drag and Drop Zone for CSV */}
                    <label className="player-photo-dropzone d-block cursor-pointer">
                      <input
                        type="file"
                        accept=".csv,text/csv,text/plain"
                        className="d-none"
                        onChange={handleCsvFileChange}
                      />
                      <div className="py-2">
                        <div className="fs-3 mb-1">📄</div>
                        <div className="small fw-bold text-white mb-0.5">
                          {csvFileName ? `Selected: ${csvFileName}` : 'Click or drop your CSV file here'}
                        </div>
                        <span className="text-secondary text-xs">
                          Supports category-sectioned Excel/CSV (NO as Player Number, Student Name, Position, School) &amp; standard CSVs
                        </span>
                      </div>
                    </label>

                    {/* Preview Table */}
                    {csvPreview.length > 0 && (
                      <div className="mt-2">
                        <div className="d-flex align-items-center justify-content-between mb-2">
                          <span className="text-white small fw-bold">
                            Found {csvPreview.length} player(s) • {csvPreview.filter((p) => p.photo_url).length} with photo URL
                          </span>
                          <span className="badge badge-emerald px-2 py-0.5 rounded-pill text-xs">Ready for Import</span>
                        </div>
                        <div className="table-responsive border border-secondary border-opacity-25 rounded-3" style={{ maxHeight: 240 }}>
                          <table className="table table-dark table-hover mb-0 align-middle text-xs">
                            <thead className="table-dark text-white-50 text-uppercase border-secondary border-opacity-25">
                              <tr>
                                <th>#</th>
                                <th className="text-warning">Player No.</th>
                                <th>Photo</th>
                                <th>Name</th>
                                <th>Position</th>
                                <th>Category</th>
                                <th>Grade</th>
                                <th>Lot</th>
                                <th>Base Price</th>
                              </tr>
                            </thead>
                            <tbody>
                              {csvPreview.map((p, idx) => (
                                <tr key={idx} className="border-secondary border-opacity-15">
                                  <td className="text-secondary font-monospace">{idx + 1}</td>
                                  <td>
                                    <span className="badge bg-warning text-dark font-monospace fw-bold px-2 py-0.5 rounded-pill">
                                      #{p.playerno ?? p.player_number ?? p.chest_number ?? '—'}
                                    </span>
                                  </td>
                                  <td>
                                    <div className="player-photo-preview" style={{ width: 32, height: 32 }}>
                                      {p.photo_url ? (
                                        <img src={p.photo_url} alt={p.full_name} />
                                      ) : (
                                        <div className="w-100 h-100 d-flex align-items-center justify-content-center text-secondary" style={{ fontSize: '0.8rem' }}>
                                          📷
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className="fw-bold text-white">{p.full_name}</td>
                                  <td className="text-capitalize text-secondary">{p.playing_position?.replace(/_/g, ' ')}</td>
                                  <td>
                                    <span className={`badge px-1.5 py-0.5 rounded-pill text-xs fw-bold ${getCategoryBadgeClass(p.player_category)}`}>
                                      {formatCategoryLabel(p.player_category)}
                                    </span>
                                  </td>
                                  <td><span className="badge badge-gold px-1.5 py-0.5 text-xs">{p.player_grade}</span></td>
                                  <td>Lot {p.lot_number}</td>
                                  <td className="font-monospace text-warning fw-bold">₹{Number(p.base_price).toLocaleString()}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-3 rounded-3 bg-dark bg-opacity-60 border border-secondary border-opacity-25">
                    <h6 className="fw-bold text-white mb-1">Import from Official Registrations</h6>
                    <p className="text-secondary small mb-3">
                      Pulls all verified, approved tournament player registrations directly into the auction pool.
                      Uploaded player photos, identity docs, positions, heights, weights, and categories will be automatically imported and mapped.
                    </p>
                    <button
                      type="button"
                      className="btn btn-sm btn-info rounded-pill px-4 py-2 fw-bold text-xs d-inline-flex align-items-center gap-2"
                      onClick={handleRunRegistrationsImport}
                      disabled={loading}
                    >
                      <span>📥 Run Registration Import Now</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="modal-footer border-top border-secondary border-opacity-25 px-4 py-3 d-flex align-items-center justify-content-between">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                  onClick={closeImportModal}
                >
                  Close
                </button>
                {importTab === 'csv' && csvPreview.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary rounded-pill px-4 py-1.5 fw-bold text-xs shadow"
                    onClick={handleExecuteBulkImport}
                    disabled={csvLoading}
                  >
                    {csvLoading ? 'Importing...' : `Import ${csvPreview.length} Player(s) to Pool →`}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM LOAD TO PODIUM MODAL */}
      {pendingHammerPlayer && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-confirm-card text-white p-4 shadow-2xl">
              <div className="d-flex align-items-center justify-content-between mb-3 border-bottom border-secondary border-opacity-30 pb-2.5">
                <div className="d-flex align-items-center gap-2">
                  <span className="badge badge-gold px-2.5 py-1 rounded-pill text-xs fw-extrabold text-uppercase">
                    Podium Selection
                  </span>
                  <h5 className="modal-title fw-extrabold text-white mb-0 fs-6">
                    Allow Player to Hammer Podium
                  </h5>
                </div>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => setPendingHammerPlayer(null)}
                  aria-label="Close"
                ></button>
              </div>

              <div className="text-center py-2">
                <div className="fs-1 mb-2">🔨</div>
                <h4 className="fw-black text-white mb-1 fs-5">
                  Put {pendingHammerPlayer.full_name} on Live Podium?
                </h4>
                <p className="text-white-50 text-xs mb-3">
                  This player will be set as the active podium target for all franchise paddles in the live auction.
                </p>

                <div className="auction-sub-card p-3 text-start mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-1.5">
                    <span className="text-white-50 text-xs">Playing Position:</span>
                    <span className="badge badge-cyan text-xs text-uppercase">{pendingHammerPlayer.playing_position}</span>
                  </div>
                  <div className="d-flex justify-content-between align-items-center mb-1.5">
                    <span className="text-white-50 text-xs">Lot & Grade:</span>
                    <strong className="text-white small">Lot #{pendingHammerPlayer.lot_number || 1} • {pendingHammerPlayer.player_grade || 'Grade A'}</strong>
                  </div>
                  <div className="d-flex justify-content-between align-items-center">
                    <span className="text-white-50 text-xs">Starting Base Price:</span>
                    <strong className="text-warning font-monospace fs-5 fw-black">₹{Number(pendingHammerPlayer.base_price || 1000).toLocaleString()}</strong>
                  </div>
                </div>
              </div>

              <div className="d-flex align-items-center justify-content-end gap-2 pt-2 border-top border-secondary border-opacity-25">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary rounded-pill px-3.5 py-1.5 text-xs"
                  onClick={() => setPendingHammerPlayer(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary rounded-pill px-4 py-1.5 fw-bold text-xs shadow"
                  disabled={loading}
                  onClick={() => executeSendToHammer(pendingHammerPlayer)}
                >
                  {loading ? 'Activating Podium...' : '🔨 Load to Podium Now'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PODIUM SUCCESS MODAL */}
      {podiumSuccessModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-success-card text-white text-center p-4 shadow-2xl">
              <div className="modal-action-avatar bg-success text-white">
                🔨
              </div>
              <span className="badge badge-emerald px-3 py-1 rounded-pill text-xs fw-extrabold text-uppercase mx-auto mb-2">
                Now Live On Podium
              </span>
              <h2 className="fs-4 fw-black text-white mb-1">
                PLAYER ON HAMMER!
              </h2>
              <p className="text-white-50 text-xs mb-3">
                Franchises can now attribute paddle bids for this player
              </p>

              <div className="auction-sub-card p-3 mb-3 text-start">
                <h4 className="fw-extrabold text-white mb-1 fs-5">
                  {podiumSuccessModal.player.full_name}
                </h4>
                <div className="d-flex align-items-center justify-content-between text-xs text-white-50">
                  <span className="text-capitalize">{podiumSuccessModal.player.playing_position?.replace('_', ' ')}</span>
                  <span className="text-warning font-monospace fw-bold">Base: ₹{Number(podiumSuccessModal.player.base_price || 1000).toLocaleString()}</span>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light rounded-pill px-3.5 py-2 fw-semibold text-xs flex-fill"
                  onClick={() => setPodiumSuccessModal(null)}
                >
                  Stay in Player Pool
                </button>
                <Link
                  href="/auction/admin"
                  className="btn btn-sm btn-primary rounded-pill px-4 py-2 fw-bold text-xs flex-fill shadow"
                  onClick={() => setPodiumSuccessModal(null)}
                >
                  Open Live Podium ↗
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PLAYER REGISTERED MODAL */}
      {playerRegisteredModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-md modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-success-card text-white text-center p-4 shadow-2xl">
              <div className="d-flex justify-content-center mb-3">
                {playerRegisteredModal.photo_url ? (
                  <div className="player-photo-preview" style={{ width: 76, height: 76 }}>
                    <img src={playerRegisteredModal.photo_url} alt={playerRegisteredModal.name} />
                  </div>
                ) : (
                  <div className="modal-action-avatar bg-primary text-white">
                    {tournament?.sportConfig?.icon || '🏆'}
                  </div>
                )}
              </div>
              <span className="badge badge-cyan px-3 py-1 rounded-pill text-xs fw-extrabold text-uppercase mx-auto mb-2">
                Auction Pool Registered
              </span>
              <h2 className="fs-4 fw-black text-white mb-1">
                PLAYER ADDED!
              </h2>
              <p className="text-white-50 text-xs mb-3">
                Successfully enrolled into the {tournament?.sport_name || 'Tournament'} auction database
              </p>

              <div className="bg-dark bg-opacity-70 rounded-3 p-3 border border-secondary border-opacity-30 mb-3 text-start">
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="text-white-50 text-xs">Full Name:</span>
                  <strong className="text-white small fw-bold">{playerRegisteredModal.name}</strong>
                </div>
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="text-white-50 text-xs">Position:</span>
                  <span className="badge badge-cyan text-xs text-uppercase">{playerRegisteredModal.position}</span>
                </div>
                <div className="d-flex justify-content-between align-items-center mb-1">
                  <span className="text-white-50 text-xs">Lot & Grade:</span>
                  <span className="text-white small">Lot #{playerRegisteredModal.lot} • {playerRegisteredModal.grade}</span>
                </div>
                <div className="d-flex justify-content-between align-items-center">
                  <span className="text-white-50 text-xs">Base Price:</span>
                  <strong className="text-warning font-monospace fs-6 fw-bold">₹{playerRegisteredModal.basePrice}</strong>
                </div>
              </div>

              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light rounded-pill px-3.5 py-2 fw-semibold text-xs flex-fill"
                  onClick={() => setPlayerRegisteredModal(null)}
                >
                  View Player Pool
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary rounded-pill px-4 py-2 fw-bold text-xs flex-fill shadow"
                  onClick={() => {
                    setPlayerRegisteredModal(null);
                    openAddModal();
                  }}
                >
                  + Add Another Player
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IMPORT SUCCESS MODAL */}
      {importSuccessModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-sm modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-confirm-card text-white p-4 text-center shadow-2xl">
              <div className="fs-1 mb-2">📋</div>
              <h5 className="fw-bold text-white mb-1 fs-6">Import Complete!</h5>
              <p className="text-white-50 text-xs mb-3">
                Successfully imported <strong>{importSuccessModal.count}</strong> verified player(s) into the auction pool.
              </p>
              <button
                type="button"
                className="btn btn-sm btn-primary rounded-pill px-4 py-1.5 fw-bold text-xs w-100"
                onClick={() => setImportSuccessModal(null)}
              >
                View Pool
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PLAYER EDIT SAVED MODAL */}
      {editSuccessModal && (
        <div
          className="modal show d-block auction-modal-overlay"
          data-bs-theme="dark"
          tabIndex="-1"
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-sm modal-dialog-centered auction-modal-pop">
            <div className="modal-content auction-card modal-confirm-card text-white p-4 text-center shadow-2xl">
              <div className="fs-1 mb-2">✓</div>
              <h5 className="fw-bold text-white mb-1 fs-6">Player Updated!</h5>
              <p className="text-white-50 text-xs mb-3">
                <strong>{editSuccessModal.playerName}</strong> details updated (Base: ₹{Number(editSuccessModal.basePrice || 1000).toLocaleString()}, Lot #{editSuccessModal.lot}).
              </p>
              <button
                type="button"
                className="btn btn-sm btn-primary rounded-pill px-4 py-1.5 fw-bold text-xs w-100"
                onClick={() => setEditSuccessModal(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
