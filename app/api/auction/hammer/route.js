import { NextResponse } from 'next/server';
import { advanceHammer, finalizeSale, markPlayerUnsold, undoLastAction, undoLastBid, undoLastSale, setStageView } from '@/lib/auction-db';
import { isAuctionAdmin } from '@/app/auction/actions';

export const dynamic = 'force-dynamic';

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
      return NextResponse.json({ error: 'Unauthorized. Only the main admin can execute hammer actions.' }, { status: 403 });
    }

    const body = await request.json();
    const { action, stage, view, tournamentId } = body;

    if (action === 'stage_view' || action === 'set_stage_view') {
      const result = await setStageView(view || 'podium', tournamentId);
      return NextResponse.json(result);
    }

    if (action === 'stage') {
      const result = await advanceHammer(Number(stage), tournamentId);
      return NextResponse.json(result);
    }

    if (action === 'sold' || action === 'finalize') {
      const result = await finalizeSale(tournamentId);
      return NextResponse.json(result);
    }

    if (action === 'unsold') {
      const result = await markPlayerUnsold(tournamentId);
      return NextResponse.json(result);
    }

    if (action === 'undo_bid') {
      const result = await undoLastBid(tournamentId);
      if (!result.success) {
        return NextResponse.json({ error: result.message || 'Failed to revert bid' }, { status: 400 });
      }
      return NextResponse.json(result);
    }

    if (action === 'undo_sale') {
      const result = await undoLastSale(tournamentId);
      if (!result.success) {
        return NextResponse.json({ error: result.message || 'Failed to revert sale' }, { status: 400 });
      }
      return NextResponse.json(result);
    }

    if (action === 'undo' || action === 'revert_step') {
      const result = await undoLastAction(tournamentId);
      if (!result.success) {
        return NextResponse.json({ error: result.message || 'Failed to revert last step' }, { status: 400 });
      }
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: 'Unknown hammer action' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Hammer action failed' }, { status: 400 });
  }
}
