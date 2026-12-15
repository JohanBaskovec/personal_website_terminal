# Third-party files

Served as they are (no CDN: the CSP only allows this site's own files).

| File                 | What                                                      | License                   |
|----------------------|-----------------------------------------------------------|---------------------------|
| `three.js`           | [Three.js](https://threejs.org) 0.187.0, only what `laptop.js` uses, minified | MIT, `LICENSE-three.txt` |
| `orbitron-700.woff2` | [Orbitron](https://github.com/theleagueof/orbitron) Bold, Latin (from `@fontsource/orbitron` 5.3.1) | OFL 1.1, `LICENSE-orbitron.txt` |

## Rebuilding three.js

After using another Three.js class in `laptop.js` (or to update Three.js),
export every `THREE.Something` that `laptop.js` uses from the npm package and
bundle that with esbuild:

    cd "$(mktemp -d)"
    npm pack three@0.187.0 && tar xzf three-*.tgz
    names=$(grep -o 'THREE\.[A-Za-z0-9_]*' /path/to/static/laptop.js | sed 's/THREE\.//' | sort -u | paste -sd, -)
    echo "export { $names } from './package/build/three.module.js';" > entry.js
    npx esbuild@0.25 entry.js --bundle --minify --format=esm --legal-comments=inline --outfile=/path/to/static/vendor/three.js
