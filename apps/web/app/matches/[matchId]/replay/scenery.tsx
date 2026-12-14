import { memo } from "react"
import type { Environment } from "./presentation.js"

// The playable grid never stretches. Only the distant scenery fills the
// space outside the Pixi projection when the viewport changes.
export const Scenery = memo(function Scenery({
  environment,
}: {
  environment: Environment
}) {
  const garden = environment === "garden"
  return (
    <svg
      aria-hidden="true"
      className="replay-scenery"
      viewBox="0 0 240 160"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor={garden ? "#3267a1" : "#442965"} />
          <stop offset=".34" stopColor={garden ? "#79d7d6" : "#df6274"} />
          <stop offset=".6" stopColor={garden ? "#ffe6a9" : "#ffbd69"} />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0h240v160H0z" />
      <path fill={garden ? "#10273d" : "#14132a"} d="M0 100h240v60H0z" />
      {[3, 12, 18, 30, 45, 50, 199, 211, 225, 232, 237].map((x, i) => (
        <path
          key={x}
          fill="#fff8c8"
          transform={`translate(${x} ${(i * 17 + 3) % 40})`}
          d={i % 3 ? "M0 0h1v1H0z" : "M0 -1h1v3H0zM-1 0h3v1h-3z"}
        />
      ))}
      <path
        fill="#ffe096"
        d="M217 22h10v2h4v3h2v4h2v10h-2v4h-2v3h-4v2h-10v-2h-4v-3h-2v-4h-2V31h2v-4h2v-3h4z"
      />
      <path
        fill={garden ? "#ffeec4" : "#ff997e"}
        d="M0 33h9v-3h6v-2h9v3h6v3h14v2H0zM205 39h24v-2h11v4h-35zM0 46h22v1H0zM219 47h21v1h-21z"
      />
      {garden ? (
        <>
          <path
            fill="#5ca09d"
            d="M0 44l16 18 11-9 24 28h142l18-21 10 7 19-15v108H0z"
          />
          <path
            fill="#356580"
            d="M0 50l29 35 8-15 20 5h140l14 3 19-12 10 5v89H0z"
          />
          {[0, 1].map((side) => (
            <g
              key={side}
              transform={side ? "translate(240 7) scale(-1 1)" : ""}
            >
              <path fill="#173a57" d="M0 74h12v12h14v7h20v67H0z" />
              <path
                fill="#55ac79"
                d="M0 72h12v4H0zM12 84h14v5H12zM26 90h18v4H26z"
              />
              <path fill="#66dbd5" d="M14 84h9v51h-9z" />
              <path
                fill="#b9fbe6"
                d="M15 84h2v22h-2zM21 90h1v34h-1zM18 114h1v12h-1z"
              />
              <path fill="#4dabc1" d="M0 131h50v29H0z" />
              <path
                fill="#beffe8"
                d="M10 130h4v-3h4v2h7v2h3v2H10zM8 137h18v1H8z"
              />
              {[0, 8, 30, 37].map((x, i) => (
                <g key={x} transform={`translate(${x} ${i % 2 ? 86 : 63})`}>
                  <path fill="#122d42" d="M-1 0h3v34h-3z" />
                  <path
                    fill="#174953"
                    d="M0-16l-6 15h3l-6 11h4l-8 12h26L6 10h4L4-1h3z"
                  />
                  <path fill="#23806a" d="M0-16l-6 15h3l-6 11h4l-8 12L0 17z" />
                </g>
              ))}
              <path fill="#10273d" d="M0 100h5v20h4v16h4v8h10v4h8v12H0z" />
            </g>
          ))}
        </>
      ) : (
        <>
          {[0, 1].map((side) => (
            <g
              key={side}
              transform={side ? "translate(240 15) scale(-1 1)" : ""}
            >
              <path
                fill="#a34c6c"
                d="M0 56h6v14h5v-4h6v9h8V61h5v14h8v-6h8v91H0z"
              />
              <path fill="#753b60" d="M0 72h8v9h12v-3h7v5h8v-7h10v84H0z" />
              <path
                fill="#754266"
                d="M11 59v-7H6v-4H2v-7H0v-9h6v7h5v5h6v6h-3v9z"
              />
              <path fill="#613858" d="M0 35h4v7h4v4h5v5H8v-3H4v-5H0z" />
              <path
                fill="#392749"
                d="M8 56h10v4h-1v22h2v9h10v-5h8v10h14v64H0V82h7v-9h2V60H8z"
              />
              <path
                fill="#d67363"
                d="M8 56h10v1H8zM15 60h2v10h-2zM15 74h2v8h-2zM19 91h10v1H19z"
              />
              <path
                fill="#221d38"
                d="M7 69h12v4H7zM0 97h9v5h5v7h10v-7h5v-6h12v64H0z"
              />
              {[2, 8, 14, 20, 26, 32, 38].map((x, i) => (
                <g key={x}>
                  <path
                    fill="#f59760"
                    d={`M${x} ${i % 2 ? 115 : 119}h2v5h-2z`}
                  />
                  <path
                    fill="#ffcf74"
                    d={`M${x} ${i % 2 ? 118 : 122}h2v2h-2z`}
                  />
                  <path fill="#c05c62" d={`M${x} ${i % 2 ? 94 : 87}h2v2h-2z`} />
                </g>
              ))}
              <path fill="#19152f" d="M0 125h6v6h11v-3h16v7h20v25H0z" />
              <path fill="#a94855" d="M0 138h40v13H0z" />
              <path fill="#ff8a51" d="M0 139h15v1h6v-1h22v5H0z" />
              <path fill="#ffd475" d="M5 140h8v1H5zM22 141h6v1h-6z" />
              <path fill="#14132a" d="M0 143h6v4h13v-2h13v-3h24v18H0z" />
            </g>
          ))}
        </>
      )}
    </svg>
  )
})
