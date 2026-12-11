const fs = require("fs");
const phaser = fs.readFileSync("node_modules/phaser/dist/phaser.min.js", "utf8");
const game = fs.readFileSync("src/game.js", "utf8");
if (phaser.includes("</script")) throw new Error("phaser contains </script");
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>Trivia Quest</title>
<!-- Poki SDK: loaded from Poki's own CDN, the only external script allowed -->
<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>
<style>
  html, body { margin: 0; height: 100%; background: #1d2b53; overflow: hidden; touch-action: manipulation; }
  #game { width: 100%; height: 100%; }
  canvas { display: block; }
</style>
</head>
<body>
<div id="game"></div>
<script>${phaser}</script>
<script>${game}</script>
</body>
</html>
`;
fs.writeFileSync("dist/index.html", html);
console.log("built dist/index.html", (html.length / 1024 / 1024).toFixed(2), "MB");
