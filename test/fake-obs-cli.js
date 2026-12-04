// OBS simulado como proceso (para pruebas de navegador): node test/fake-obs-cli.js <puerto> [contraseña]. Lee órdenes por stdin: «scene Nombre».
const { createFakeObs } = require("./fake-obs");
const o = createFakeObs({ port: +process.argv[2], password: process.argv[3] || "", current: "Juego" });
console.log("listo");
require("readline").createInterface({ input: process.stdin }).on("line", (l) => { const m = /^scene (.+)$/.exec(l); if (m) o.setScene(m[1]); });
