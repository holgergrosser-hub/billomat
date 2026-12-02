/**
 * Netlify Function: Abgleich Billomat → Supabase sofort ausführen.
 *   GET /.netlify/functions/billomat-sync-now
 *   Header x-admin-token: <BILLOMAT_ADMIN_TOKEN | FAELLIG_TOKEN>  (oder ?token=…)
 *
 * Historie nachladen (nur bezahlte/stornierte Rechnungen, die noch fehlen):
 *   ?jahr=2024             ganzes Jahr (Rechnungsdatum)
 *   ?jahr=2024&quartal=1   nur ein Quartal (falls ein ganzes Jahr zu lange dauert)
 */

'use strict';

const { authorize } = require('../../billomat/auth');
const { syncForderungen, syncHistorie } = require('../../billomat/sync-forderungen');

function json(statusCode, obj) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    body: JSON.stringify(obj)
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') {
    return json(405, { ok: false, error: 'Method not allowed' });
  }
  if (!authorize(event)) return json(401, { ok: false, error: 'Unauthorized' });

  const lines = [];
  const q = event.queryStringParameters || {};
  if (q.jahr) {
    const jahr = Number.parseInt(String(q.jahr), 10);
    const quartal = q.quartal ? Number.parseInt(String(q.quartal), 10) : 0;
    if (!(jahr >= 2000 && jahr <= 2100) || !(quartal >= 0 && quartal <= 4)) {
      return json(400, { ok: false, error: 'jahr=JJJJ (und optional quartal=1–4) angeben' });
    }
    const m1 = quartal ? (quartal - 1) * 3 + 1 : 1;
    const m2 = quartal ? m1 + 2 : 12;
    const von = `${jahr}-${String(m1).padStart(2, '0')}-01`;
    const bis = new Date(Date.UTC(jahr, m2, 0)).toISOString().slice(0, 10);
    try {
      const historie = await syncHistorie({ von, bis, log: (m) => lines.push(m) });
      return json(200, { ok: true, ...historie, protokoll: lines });
    } catch (e) {
      return json(502, { ok: false, von, bis, fehler: e.message || String(e), protokoll: lines });
    }
  }
  const result = await syncForderungen({ log: (m) => lines.push(m) });
  return json(result.ok ? 200 : 502, { ...result, protokoll: lines });
};
