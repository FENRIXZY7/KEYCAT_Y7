// SHIM SOLO PARA PRUEBAS (express real no está instalable sin red)
const fs = require("fs"), path = require("path");
function express() {
  const routes = [], mws = [];
  const app = (req, res) => {
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
    const url = req.url.split("?")[0];
    let i = 0;
    const next = () => {
      const m = mws[i++]; if (!m) {
        for (const r of routes) { if (r.method !== req.method) continue; const mm = r.re.exec(url); if (mm) { req.params = {}; r.keys.forEach((k, j) => (req.params[k] = mm[j + 1])); return r.fn(req, res); } }
        res.statusCode = 404; return res.end("not found");
      } m(req, res, next);
    }; next();
  };
  app.use = (f) => mws.push(f);
  for (const method of ["get", "post"]) app[method] = (p, fn) => { const keys = []; const re = new RegExp("^" + p.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "$"); routes.push({ method: method.toUpperCase(), re, keys, fn }); };
  return app;
}
express.json = () => (req, res, next) => { if (req.method !== "POST") return next(); let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { try { req.body = JSON.parse(b || "{}"); } catch { req.body = {}; } next(); }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".css": "text/css" };
express.static = (dir) => (req, res, next) => { let p = req.url.split("?")[0]; if (p === "/") p = "/index.html"; const f = path.join(dir, p); if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return next(); res.setHeader("Content-Type", TYPES[path.extname(f)] || "application/octet-stream"); res.end(fs.readFileSync(f)); };
module.exports = express;
