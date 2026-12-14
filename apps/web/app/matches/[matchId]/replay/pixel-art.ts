import type { Team, TeamArt } from "./presentation.js"

// Hand-drawn 16×16 masks. The palette follows the seat, the outline follows
// the team. The same pixels supply the score portraits and the Pixi textures.
const masks: Record<TeamArt, string[]> = {
  rook: [
    "......####......",
    ".....#wwhh#.....",
    "....#wwhhhm#....",
    "...##hhmmms##...",
    "..#wwwwhhhmms#..",
    ".#wwhhhhmmmmms#.",
    ".#whhmmmmmmsss#.",
    ".#mm########mm#.",
    ".#ms##ww##ww#s#.",
    ".#ss##ww##ww#s#.",
    "..##s######s##..",
    ".#hhmmmmmmmshh#.",
    ".#mm#smaams#mm#.",
    "..##mssssssm##..",
    "...#hh####hh#...",
    "...####..####...",
  ],
  fox: [
    ".##..........##.",
    ".#h#........#h#.",
    ".#mh########hm#.",
    ".#mahhhhhmmham#.",
    ".#mhhhhhhmmmmm#.",
    "..#hhmmmmmmms#..",
    "..#m##mmmm##m#..",
    ".#wh##mhhm##hw#.",
    ".#wwwhh##hhwww#.",
    "..#wwww##wwww#..",
    "...##wwwwww##...",
    "..#hmmaaaammh#..",
    "..#mm#maam#mm#..",
    "...##mssssm##...",
    "...#hh####hh#...",
    "...####..####...",
  ],
}
const colors = {
  Blue: { h: "#67e9ff", m: "#249cff", s: "#3752ba", a: "#ffe277" },
  Orange: { h: "#ffcd58", m: "#ff8538", s: "#c44736", a: "#e14b53" },
}

export function pixels(team: Team, stone = false, shock = false) {
  const palette: Record<string, string> = {
    "#": "#100e23",
    w: "#fff8d9",
    ...colors[team.side],
    ...(stone
      ? { w: "#b5b7cc", h: "#dad9e0", m: "#9295ac", s: "#60617c", a: "#4a475f" }
      : {}),
  }
  const rows = masks[team.art].slice()
  if (shock) {
    rows[6] = "..############.."
    rows[7] = "..#wwwww#wwww#.."
    rows[8] = "..#ww#ww#ww#w#.."
    rows[9] = "..#wwwww#wwww#.."
    rows[10] = "...####aa####..."
  }
  if (stone) {
    rows[4] = "..#hhhm#hhmms#.."
    rows[5] = ".#hhhmm#mmmms#.."
    rows[6] = "..#mmm#mmmmmss#."
    rows[7] = "..#mm#mm#mmmms#."
    rows[8] = "..#ms##mm##mms#."
    rows[9] = "..#ssmmmmmmss#.."
    rows[13] = "..############.."
    rows[14] = ".#hhhhhhhhhhhh#."
    rows[15] = ".##############."
  }
  return rows.flatMap((row, y) =>
    Array.from(row, (key, x) => ({ x, y, fill: palette[key] })).filter(
      (p) => p.fill,
    ),
  )
}
