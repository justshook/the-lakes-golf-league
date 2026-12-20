import { summarizeCard } from '../lib/live-scoring.js';
export const demoKey = 'lakes-live-scorecards-v1';
export function demoCards() { try { return JSON.parse(sessionStorage.getItem(demoKey) || '[]'); } catch { return []; } }
export const demoScoresFromCards = cards => cards.filter(c => c.submitted_at).flatMap(card => card.member_ids.map(id => ({ player_id: id, week_id: card.week_id, gross_score: card.gross_scores.reduce((a, b) => a + b, 0), net_score: summarizeCard(card).net, handicap_used: card.handicap_used, is_team_score: Boolean(card.team_id) })));
