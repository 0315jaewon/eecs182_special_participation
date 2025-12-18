# EECS182 Extra Credit Directory — Special Participation D

This is a static, drop-in website that renders a searchable directory of Special Participation D submissions.

## Files
- index.html
- styles.css
- app.js
- special_participation_d_raw.json  (your crawler output)

## How to run locally
Option A (simplest): open `index.html` in a browser.

If your browser blocks local `fetch()` from file://, use a tiny local server:

### Python
```bash
python -m http.server 8000
# then open http://localhost:8000
