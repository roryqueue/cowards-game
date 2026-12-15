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
// Match the live silhouette above the plinth so the rising stone edge
// never reveals a different facing. The cracks are carved into each view.
const stoneFront: Record<TeamArt, string[]> = {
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
const stoneBack: Record<TeamArt, string[]> = {
  rook: [
    "......####......",
    ".....#whhm#.....",
    "....#whhmms#....",
    "...##hmmsss##...",
    "..#wwhhhhshmm#..",
    ".#whhhhmsmmmms#.",
    ".#hhhmmsmmmmss#.",
    ".#hmmmmmsmmmss#.",
    ".#mmmmmsmmmsss#.",
    ".#ssssssssssss#.",
    "..############..",
    ".#hh#wwhhmm#hh#.",
    ".#mm#hmmmmh#mm#.",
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
    "..#mmmmmsmmms#..",
    ".#hmmmmsmmmmmh#.",
    ".#mmmmsmmmmsss#.",
    "..#ssssssssss#..",
    "...##########...",
    ".##hmwhhhhmmh#..",
    ".#ww#hmmmmhmm#..",
    ".#hhm#########..",
    ".#wwhhhhhhhmms#.",
    ".##############.",
  ],
}
const stoneRight: Record<TeamArt, string[]> = {
  rook: [
    ".....####.......",
    "....#whhm#......",
    "...#whhmms#.....",
    "..##hmmsss##....",
    ".#wwwwhshhhm##..",
    ".#whhhshmmmmmh#.",
    ".#hhhms#########",
    ".#hmmms###whh#..",
    ".#mmmsm###whm#..",
    "..#ssss###hmm#..",
    "...#sss######...",
    ".##hh#whh#mm#...",
    "#hmss#hmm#smm#..",
    "###.#########...",
    ".#wwhhhhhhhmms#.",
    ".##############.",
  ],
  fox: [
    "..##.....##.....",
    "..#w#...#h#.....",
    "..#hw###hm#.....",
    "..#hmwwhhhm#....",
    "..#hwhshhmmm#...",
    "..#hhshmmmmms#..",
    ".#hmmmms##mms#..",
    ".#hmmmsm##hwww##",
    "..#mmsmwhhhhhm##",
    "...#mhhmmmmms#..",
    ".##.##mmmmm##...",
    "#ww#hhhhhhmm#...",
    "#hhm#hmmm#mm#...",
    ".#mm#########...",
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

export function spriteKey(team: Team, pose: Pose) {
  const id = team.custom?.id ?? team.art
  return pose.stoneRows === 16
    ? [id, "statue", pose.facing].join("/")
    : [team.side, id, pose.facing, pose.shock, pose.stoneRows].join("/")
}

function graniteTone(hex: string) {
  const rgb = parseInt(hex.slice(1), 16)
  const brightness =
    ((rgb >> 16) * 3 + ((rgb >> 8) & 255) * 6 + (rgb & 255)) / 10
  return brightness < 52
    ? "#100e23"
    : brightness < 108
      ? granite.s
      : brightness < 165
        ? granite.m
        : brightness < 220
          ? granite.h
          : granite.w
}

export function pixels(team: Team, pose?: Pose) {
  const { facing = "DOWN", shock = false, stoneRows = 0 } = pose ?? {}
  if (team.custom) {
    const set = team.custom.set
    const rows =
      facing === "UP" ? set.back : facing === "DOWN" ? set.front : set.right
    const stone = set.palette.map(graniteTone)
    return rows.flatMap((row, y) =>
      Array.from(row, (key, i) => {
        const frozen = y >= 16 - stoneRows
        const x = facing === "LEFT" ? 15 - i : i
        let fill: string | undefined
        if (frozen && y >= 14 && x >= 1 && x <= 14)
          fill = y === 14 ? granite.h : granite.s
        else if (key !== ".")
          fill = frozen
            ? key === "t"
              ? granite.m
              : stone[Number(key)]
            : key === "t"
              ? shock
                ? "#fff8d9"
                : colors[team.side].m
              : set.palette[Number(key)]
        return { x, y, fill }
      }).filter((p) => p.fill),
    )
  }
  const palette: Record<string, string> = {
    "#": "#100e23",
    w: "#fff8d9",
    ...colors[team.side],
  }
  const stonePalette: Record<string, string> = { "#": "#100e23", ...granite }
  const profile = facing === "LEFT" || facing === "RIGHT"
  const statue = (
    profile ? stoneRight : facing === "UP" ? stoneBack : stoneFront
  )[team.art]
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
    const line = frozen ? statue[y]! : row
    return Array.from(line, (key, i) => ({
      x: facing === "LEFT" ? 15 - i : i,
      y,
      fill: frozen ? stonePalette[key] : palette[key],
    })).filter((p) => p.fill)
  })
}
