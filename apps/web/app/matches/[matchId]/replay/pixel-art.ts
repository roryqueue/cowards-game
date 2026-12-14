import type { Direction } from "@cowards/spec"
import type { Team, TeamArt } from "./presentation.js"

// Hand-drawn 16×16 masks. The palette follows the seat, the outline follows
// the team. The same pixels supply the score portraits and the Pixi textures.
const front: Record<TeamArt, string[]> = {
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
// The broad cape and tail read as a back even when a cell is only 20px.
// A single profile keeps the forward eye, brim and muzzle aligned on turns.
const back: Record<TeamArt, string[]> = {
  rook: [
    "......####......",
    ".....#wwhh#.....",
    "....#whhhmm#....",
    "...##hhmmms##...",
    "..#wwhhhhhmms#..",
    ".#whhhhmmmmmsm#.",
    ".#hhhmmmmmmmms#.",
    ".#hmmmmmmmmmss#.",
    ".#mmmmmmmmmsss#.",
    ".#ssssssssssss#.",
    "..############..",
    ".#hh#hhaahh#hh#.",
    ".#mm#hmmmmh#mm#.",
    "..##hmmssmmh##..",
    "...#ssssssss#...",
    "...####..####...",
  ],
  fox: [
    ".##..........##.",
    ".#h#........#h#.",
    ".#mh########hm#.",
    ".#mhwhhhhhhhhm#.",
    ".#mhhhhhhmmmms#.",
    "..#hhhmmmmmmm#..",
    "..#mmmmmmmmms#..",
    ".#hmmmmmmmmmmh#.",
    ".#mmmmmmmmmmms#.",
    "..#ssssssssss#..",
    "...##########...",
    ".##hmmaaaammh#..",
    ".#ww#mmmmmsmm#..",
    ".#wwhmmmsms##...",
    "..#hmmmsssmm#...",
    "...####..####...",
  ],
}
const right: Record<TeamArt, string[]> = {
  rook: [
    ".....####.......",
    "....#whhh#......",
    "...#whhmmm#.....",
    "..##hmmsss##....",
    ".#whhhhhhmmm##..",
    ".#hhhmmmmmmmmh#.",
    ".#hmmmm#########",
    ".#mmmms###www#..",
    ".#mmmms###www#..",
    "..#ssss###www#..",
    "...#sss######...",
    ".##aa#hhh#mm#...",
    "#aass#mmm#smm#..",
    "###.#m###ms##...",
    "....#hh##mhh#...",
    "....####.####...",
  ],
  fox: [
    "..##.....##.....",
    "..#h#...#h#.....",
    "..#mh###hm#.....",
    "..#mahhhhhm#....",
    "..#mahhhhmmm#...",
    "..#mhhmmmmmmm#..",
    ".#mmmmmm##mmm#..",
    ".#mhmmmm##hwww##",
    "..#mmhhwwwwwww##",
    "...#mwwwwwwww#..",
    ".##.##wwwww##...",
    "#ww#maaaaaam#...",
    "#whm#hhmm#mm#...",
    ".#mm#mmm#ms#....",
    "..###hh##mhh#...",
    "....####.####...",
  ],
}
const statue: Record<TeamArt, string[]> = {
  rook: [
    "......####......",
    ".....#whhm#.....",
    "....#whhmms#....",
    "...##hmmsss##...",
    "..#wwwwwswhhm#..",
    ".#whhhhsmmmmsm#.",
    ".#hhhmmsmmmmss#.",
    ".#mmmms######s#.",
    ".#mssmswhswhss#.",
    ".#sssmmhsshmss#.",
    "..##ssssssss##..",
    "..#hhmmhhmmhh#..",
    "..#mmsmssmsmm#..",
    "..############..",
    ".#wwhhhhhhhmms#.",
    ".##############.",
  ],
  fox: [
    ".##..........##.",
    ".#w#........#h#.",
    ".#hw########hm#.",
    ".#hmwwwwhshhmm#.",
    ".#hwhhhhshmmms#.",
    "..#hhmmmmsmms#..",
    "..#mssmmms#ms#..",
    ".#hh##mmsm##mm#.",
    ".#hmmhm##hmmms#.",
    "..#mmhhsshhms#..",
    "...##mmmmms##...",
    "..#hhmhhhhmhh#..",
    "..#mmsmssmsmm#..",
    "..############..",
    ".#wwhhhhhhhmms#.",
    ".##############.",
  ],
}
const colors = {
  Blue: { h: "#67e9ff", m: "#249cff", s: "#3752ba", a: "#ffe277" },
  Orange: { h: "#ffcd58", m: "#ff8538", s: "#c44736", a: "#e14b53" },
}

const granite = { w: "#fff3d9", h: "#d4d4e1", m: "#9396ae", s: "#52536e" }

export interface Pose {
  facing: Direction
  shock: boolean
  stoneRows: number
}

export function pixels(team: Team, pose?: Pose) {
  const { facing = "DOWN", shock = false, stoneRows = 0 } = pose ?? {}
  const palette: Record<string, string> = {
    "#": "#100e23",
    w: "#fff8d9",
    ...colors[team.side],
  }
  const stonePalette: Record<string, string> = { "#": "#100e23", ...granite }
  const profile = facing === "LEFT" || facing === "RIGHT"
  const rows = (profile ? right : facing === "UP" ? back : front)[
    team.art
  ].slice()
  if (shock && facing === "DOWN") {
    rows[6] = "..############.."
    rows[7] = "..#wwwww#wwww#.."
    rows[8] = "..#ww#ww#ww#w#.."
    rows[9] = "..#wwwww#wwww#.."
    rows[10] = "...####aa####..."
  } else if (shock && profile) {
    rows[5] = "..#hhhmm#####..."
    rows[6] = ".#mmmmm#wwwww#.."
    rows[7] = ".#mmmmm#www#w#.."
    rows[8] = ".#mmmmm#wwwww##."
    rows[9] = "..#mmsmm#####..."
  }
  return rows.flatMap((row, y) => {
    const frozen = y >= 16 - stoneRows
    const line = frozen ? statue[team.art][y]! : row
    return Array.from(line, (key, i) => ({
      x: facing === "LEFT" && !frozen ? 15 - i : i,
      y,
      fill: frozen ? stonePalette[key] : palette[key],
    })).filter((p) => p.fill)
  })
}
