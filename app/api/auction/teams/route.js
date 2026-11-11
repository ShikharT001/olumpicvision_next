import { NextResponse } from 'next/server';
import {
  getAuctionTeams,
  createAuctionTeam,
  updateAuctionTeam,
  deleteAuctionTeam,
  updateTournamentPools,
  seedTournamentDefaultTeams,
  grantTeamPurse,
  setTeamLimit,
} from '@/lib/auction-db';
import { isAuctionAdmin } from '@/app/auction/actions';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const tournamentId = searchParams.get('tournamentId');
    const teams = await getAuctionTeams(tournamentId);
    return NextResponse.json({ teams });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Failed to fetch teams' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const adminHeader = String(request.headers.get('x-admin-key') || '').trim().toLowerCase();
    const allowedKeys = [
      'pdvladmin2026',
      'admin',
      'olumpicvision',
      'admin123',
      '7890',
      process.env.AUCTION_ADMIN_PASSWORD ? String(process.env.AUCTION_ADMIN_PASSWORD).toLowerCase() : null,
      process.env.ADMIN_PASSWORD ? String(process.env.ADMIN_PASSWORD).toLowerCase() : null,
    ].filter(Boolean);

    const isAdmin = (await isAuctionAdmin()) || allowedKeys.includes(adminHeader);
    if (!isAdmin) {
      return NextResponse.json(
        { error: 'Unauthorized. Only the main admin can create or modify teams.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { action, tournamentId, teamId, ...teamData } = body;

    // Set spending limit for team(s) from admin panel
    if (action === 'set_limit' || action === 'set_team_limit') {
      const { limitAmount, resetRemaining, targetAll } = body;
      const result = await setTeamLimit({
        tournamentId,
        teamId,
        limitAmount: Number(limitAmount),
        resetRemaining: Boolean(resetRemaining),
        targetAll: Boolean(targetAll),
      });
      return NextResponse.json(result);
    }

    // Seed default franchise teams for tournament
    if (action === 'seed_defaults') {
      const seeded = await seedTournamentDefaultTeams(tournamentId);
      return NextResponse.json({ success: true, teams: seeded });
    }

    // Bulk update tournament pools
    if (action === 'update_pools') {
      const { pools, poolAssignments } = body;
      const updatedTeams = await updateTournamentPools(tournamentId, pools || poolAssignments);
      return NextResponse.json({ success: true, teams: updatedTeams });
    }

    // Grant extra bidding purse (for unsold rounds / team assistance)
    if (action === 'grant_purse') {
      const { amount, reason, targetAll } = body;
      const result = await grantTeamPurse({
        tournamentId,
        teamId,
        amount: Number(amount),
        reason: reason || 'Unsold player round fund boost',
        targetAll: Boolean(targetAll),
      });
      return NextResponse.json(result);
    }

    // Delete team
    if (action === 'delete' && teamId) {
      const deleted = await deleteAuctionTeam(teamId);
      return NextResponse.json(deleted);
    }

    // Update existing team details / purse
    if (action === 'update' && teamId) {
      const updated = await updateAuctionTeam(teamId, teamData);
      return NextResponse.json({ team: updated });
    }

    // Create a new franchise team
    if (!teamData.team_name || !teamData.team_code) {
      return NextResponse.json({ error: 'Team name and code are required' }, { status: 400 });
    }
    const created = await createAuctionTeam(teamData, tournamentId);
    return NextResponse.json({ team: created });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Failed to process team' }, { status: 400 });
  }
}
