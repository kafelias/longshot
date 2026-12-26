// Pixel-art building blocks: a 5x7 bitmap font and the character sprites. Everything is drawn in code.

const FONT = {
  A: '0E11111F111111', B: '1E11111E11111E', C: '0E11101010110E', D: '1E11111111111E', E: '1F10101E10101F', F: '1F10101E101010',
  G: '0E11101711110E', H: '1111111F111111', I: '0E04040404040E', J: '0702020202120C', K: '11121418141211', L: '1010101010101F',
  M: '111B1515111111', N: '11191513111111', O: '0E11111111110E', P: '1E11111E101010', Q: '0E11111115120D', R: '1E11111E141211',
  S: '0F10100E01011E', T: '1F040404040404', U: '1111111111110E', V: '11111111110A04', W: '11111115151B11', X: '11110A040A1111',
  Y: '11110A04040404', Z: '1F01020408101F',
  0: '0E11111111110E', 1: '040C040404040E', 2: '0E11010608101F', 3: '1E01010E01011E', 4: '02060A121F0202', 5: '1F101E0101110E',
  6: '0608101E11110E', 7: '1F010204080808', 8: '0E11110E11110E', 9: '0E11110F01020C',
  '+': '0004041F040400', "'": '04040800000000', '!': '04040404040004', '?': '0E110106040004', '.': '00000000000004', '-': '0000001F000000',
};

export const textWidth = (text, scale = 1) => Math.max(0, String(text).length * 6 - 1) * scale;

/** Draw text with the bitmap font. `color` may be a function of the row (0-6) for gradients. */
export function drawText(ctx, text, x, y, color, scale = 1) {
  let cx = Math.round(x);
  for (const ch of String(text).toUpperCase()) {
    const glyph = FONT[ch];
    if (glyph) {
      for (let row = 0; row < 7; row++) {
        const bits = parseInt(glyph.substr(row * 2, 2), 16);
        ctx.fillStyle = typeof color === 'function' ? color(row) : color;
        for (let col = 0; col < 5; col++) if (bits & (16 >> col)) ctx.fillRect(cx + col * scale, Math.round(y) + row * scale, scale, scale);
      }
    }
    cx += 6 * scale;
  }
}

/** Text with a one-pixel dark outline, readable on any sky. */
export function drawLabel(ctx, text, x, y, color, outline = '#120a24', scale = 1) {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1]]) drawText(ctx, text, x + dx * scale, y + dy * scale, outline, scale);
  drawText(ctx, text, x, y, color, scale);
}

const PALETTE = {
  G: '#ffd34d', R: '#ff4f6d', S: '#f2b48a', K: '#1a1026', W: '#fff6e6', P: '#c2325a', D: '#8c1f45', B: '#4a2a1c', E: '#fff6e6',
  H: '#5a3420', Y: '#ffc93c', N: '#23306e', V: '#e8efff', L: '#9aa7c7',
};

const SPRITES = {
  king: [
    '..G...G...G..', '..GG.GGG.GG..', '..GGGGRGGGG..', '..GGGGGGGGG..', '...SSSSSSS...', '...SKSSSKS...', '...SSSSSSS...',
    '...WWWWWWW...', '..PWWWWWWWP..', '.PPPWWWWWPPP.', '.PPPPWWWPPPP.', '.PDPPPGPPPDP.', '.SDPPPGPPPDS.', '..PPPPPPPPP..',
    '..EKEEEKEEK..', '...BB...BB...', '...BB...BB...',
  ],
  kingJump: [
    '..G...G...G..', '..GG.GGG.GG..', '..GGGGRGGGG..', 'S.GGGGGGGGG.S', 'S..SSSSSSS..S', 'PP.SKSSSKS.PP', 'PPPSSSSSSSPPP',
    '.PPWWKKKWWPP.', '..PWWWWWWWP..', '..PPWWWWWPP..', '..PPPWWWPPP..', '..PPPPGPPPP..', '..DPPPGPPPD..', '.PPPPPPPPPPP.',
    '.EKEEEKEEEKE.', '..BB.....BB..', '.BB.......BB.',
  ],
  player: [
    '....G.G.G....', '....GGGGG....', '...HHHHHHH...', '...HSSSSSH...', '...SKSSSKS...', '...SSSSSSS...', '....SSSSS....',
    '..YYYWWWYYY..', '.YYYNYNYNYYY.', '.SYYNYNYNYYS.', '.S.YNYNYNY.S.', '...NNNNNNN...', '...NN...NN...', '...SS...SS...',
    '...VV...VV...', '...VV...VV...', '..KKK...KKK..',
  ],
  playerJump: [
    '....G.G.G....', '....GGGGG....', '...HHHHHHH...', 'S..HSSSSSH..S', 'S..SKSSSKS..S', 'YY.SSSSSSS.YY', '.YY.SKKKS.YY.',
    '..YYYWWWYYY..', '...YNYNYNY...', '...YNYNYNY...', '...YNYNYNY...', '...NNNNNNN...', '..NNN...NNN..', '..SS.....SS..',
    '.VV.......VV.', '.VV.......VV.', 'KKK.......KKK',
  ],
  ball: ['..VVV..', '.VKVVV.', 'VVVVVKV', 'VVKKVVV', 'VKKKVVV', '.VKVVK.', '..VVV..'],
  crown: [
    'G.....G.....G', 'GG...GGG...GG', 'GGG.GGGGG.GGG', 'GGGGGGGGGGGGG', 'GGRGGGVGGGRGG', 'GGGGGGGGGGGGG', 'YYYYYYYYYYYYY',
  ],
  trophy: [
    '..GGGGGGGGG..', 'GGGWGGGGGGGGG', 'G.GWGGGGGGG.G', 'G.GWGGGGGGG.G', '.GGGGGGGGGGG.', '...GGGGGGG...', '....GGGGG....', '.....GGG.....',
    '.....GGG.....', '...YYYYYYY...', '...NNNNNNN...',
  ],
  heart: ['.RR.RR.', 'RRRRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'],
};

export function drawSprite(ctx, name, x, y, scale = 1, flash = null) {
  const rows = SPRITES[name];
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = flash || PALETTE[ch];
      ctx.fillRect(Math.round(x) + c * scale, Math.round(y) + r * scale, scale, scale);
    }
  }
}

export const spriteSize = (name) => ({ w: SPRITES[name][0].length, h: SPRITES[name].length });

/** Render a sprite into its own small canvas (menu icons). */
export function paintIcon(canvas, name) {
  const { w, h } = spriteSize(name);
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (ctx) drawSprite(ctx, name, 0, 0);
}

/** Render a chunky extruded logo. Lines are stacked and centred. */
export function paintLogo(canvas, lines, face, side) {
  const pad = 2;
  const w = Math.max(...lines.map((l) => textWidth(l))) + pad * 2 + 1;
  const h = lines.length * 10 + pad + 1;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return;
  lines.forEach((line, i) => {
    const x = Math.floor((w - textWidth(line)) / 2);
    const y = pad - 1 + i * 10;
    for (const dy of [-1, 0, 1, 2, 3]) for (const dx of [-1, 0, 1]) drawText(ctx, line, x + dx, y + dy, '#160b2b');
    for (const dy of [2, 1]) drawText(ctx, line, x, y + dy, side);
    drawText(ctx, line, x, y, (row) => face[Math.min(face.length - 1, Math.floor(row / 7 * face.length))]);
  });
}
