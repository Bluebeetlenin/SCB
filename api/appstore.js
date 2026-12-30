// The App Store refuses requests from the Worker (403), so the news timer asks through here.
// Only a short list of app numbers goes to Apple, and only the fields a post shows come back.
const KEEP = ['trackId', 'version', 'trackViewUrl', 'currentVersionReleaseDate', 'releaseNotes',
  'artworkUrl512', 'artworkUrl100', 'averageUserRating', 'userRatingCount', 'genres', 'fileSizeBytes'];

module.exports = async (req, res) => {
  const ids = String(req.query.ids || '');
  if (req.method !== 'GET' || !/^\d{1,12}(,\d{1,12}){0,9}$/.test(ids)) return res.status(400).json({ error: 'bad request' });
  try {
    const r = await fetch('https://itunes.apple.com/lookup?country=us&id=' + ids,
      { headers: { 'User-Agent': 'SCB-game-news' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return res.status(502).json({ error: 'App Store ' + r.status });
    const results = (await r.json()).results.map(a => ({
      ...Object.fromEntries(KEEP.filter(k => a[k] !== undefined).map(k => [k, a[k]])),
      screenshotUrls: (a.screenshotUrls || []).slice(0, 6),
    }));
    res.setHeader('Cache-Control', 'public, s-maxage=1800');
    return res.status(200).json({ results });
  } catch (e) {
    return res.status(502).json({ error: 'App Store unreachable' });
  }
};
