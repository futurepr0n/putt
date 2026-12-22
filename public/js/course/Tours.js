function hole(name, par, lanes, features, step = 3) {
  const rows = lanes.map(([x, width], i) => ({ x, width, z: (i - 2) * step }))
  const first = rows[0], last = rows[4]
  const tee = [first.x, first.z], cup = [last.x, last.z]
  const edge = side => rows.map(({ x, width, z }) => [x + side * width, z])
  const cap = ({ x, width, z }, side) => [side, -side].map(s => [x + s * width * .62, z + side * 1.2])
  const outline = [...edge(1), ...cap(last, 1), ...edge(-1).reverse(), ...cap(first, -1)]
  const obstacles = features.map(([type, i, offset = 0, angle = 0]) =>
    ({ type, x: rows[i].x + offset, z: rows[i].z, angle }))
  return { name, par, tee, cup, outline, obstacles, route: rows.map(({x,z}) => [x,z]) }
}

function opening(name, par, x, aim) {
  return { name, par, tee: [0,-5], cup: [x,6], aim, obstacles: [] }
}

export const tours = {
  mill: {
    name: 'Windmill Run',
    holes: [
      opening('The Old Mill', 3, 1.6, 5),
      hole('Hayloft', 2, [[-1,1.4],[-1,1.8],[0,2],[1,1.7],[1,2]], [['post',2,-.9],['post',2,.9]], 1.9),
      hole('Orchard Lane', 3, [[2,1.5],[1,2.4],[-1,2.7],[-2,1.7],[-1,2.4]], [['bank',1,.7],['post',2,-.8],['post',3,.7]]),
      hole('Barn Door', 3, [[0,2.5],[0,1.3],[0,3.6],[0,1.6],[1,2.7]], [['gate',2],['rail',3,-.6,.5]], 2.5),
      hole('Switchback', 4, [[-2,1.4],[1,2.4],[2,1.7],[-1,2.4],[-2,1.6]], [['rail',1,.5,-.65],['bank',2,.3],['rail',3,-.8,.7]]),
      hole('Winnowing Fan', 3, [[1,2],[1,2.8],[0,3.8],[-1,2],[-1,1.5]], [['spinner',2],['bank',3,-.6]], 2.6),
      hole('Fence Line', 4, [[0,1.6],[-1,2.8],[0,2.9],[1,2.8],[0,2.6]], [['rail',1,1,.25],['rail',2,-1,-.35],['rail',3,1,.25],['post',2,1.4]]),
      hole('Cider Press', 3, [[2,1.6],[1,2.6],[-1,2.8],[-1,2.2],[1,2]], [['post',1,-1],['gate',2],['bank',3,.6]], 2.4),
      hole('Harvest Festival', 5, [[-1,2],[0,3.7],[1,2.8],[0,3.7],[-2,1.8]], [['spinner',1],['gate',2],['bank',3,-1.5],['post',3,.7],['post',3,2]])
    ]
  },
  garden: {
    name: 'Maple Bend',
    holes: [
      opening('Pagoda Walk', 3, -1.8, -4),
      hole('Lantern Pond', 2, [[1,1.5],[0,2.5],[0,3.4],[0,2.5],[-1,1.5]], [['post',2,-1.3],['post',2,1.3],['bank',1,1.45]], 1.8),
      hole('Bamboo Path', 3, [[-2,1.7],[-2,1.4],[0,2.8],[2,1.5],[2,1.8]], [['rail',2,-1,-.85],['rail',2,1,-.85]]),
      hole('Twin Torii', 4, [[0,1.7],[-1,2.8],[0,2],[1,2.8],[0,1.7]], [['gate',1],['bank',2,-.9],['gate',3]]),
      hole('Stone Garden', 3, [[-1,2],[0,3.4],[0,3.7],[0,3.2],[2,1.6]], [['post',1,-1],['post',1,1.6],['bank',2],['post',3,-1.8],['post',3,1]], 2.3),
      hole('Koi Crossing', 4, [[2,1.7],[0,2.3],[-2,1.6],[0,2.5],[2,1.6]], [['rail',1,.6,.8],['post',2,-.6],['rail',3,.7,-.8]]),
      hole('Moon Gate', 2, [[0,1.8],[0,1.1],[0,2],[0,1.2],[0,2.4]], [['gate',2]], 1.7),
      hole('Falling Leaves', 4, [[1,2.4],[-1,2.7],[0,3.3],[2,1.8],[0,2]], [['bank',1,.8],['spinner',2],['post',3,-.7]]),
      hole('Shogun Steps', 5, [[-2,1.7],[0,3.6],[1,2.8],[-1,2.8],[1,2.4]], [['gate',1],['rail',2,-.9,.4],['bank',2,1],['gate',3],['post',3,2]])
    ]
  },
  harbor: {
    name: 'Beacon Bay',
    holes: [
      opening('Lighthouse Point', 4, 1.9, 22),
      hole('Mooring Line', 2, [[-1,1.8],[0,2.6],[1,2.8],[1,2.2],[1,1.6]], [['post',1,-1.2],['post',2,1],['post',3,-1]], 2),
      hole('Breakwater', 3, [[1,2.7],[0,3.6],[-2,1.8],[-1,2.4],[0,2.9]], [['rail',1,1,.55],['bank',2,-.5],['rail',3,-1,-.4]]),
      hole('Dry Dock', 3, [[0,2.8],[0,1.6],[0,3.7],[0,1.3],[-1,2.4]], [['gate',2],['post',2,-2.3],['post',2,2.3]], 2.3),
      hole('Riptide', 4, [[2,1.6],[1,2.7],[0,3.4],[-1,2.7],[-2,1.6]], [['bank',1,-.8],['spinner',2],['bank',3,.8]]),
      hole('Smuggler’s Cove', 4, [[-2,1.6],[-1,2.6],[2,1.8],[1,2.6],[-2,1.7]], [['rail',1,-1,-.6],['post',2,.7],['rail',3,-1,.65]]),
      hole('Buoy Channel', 3, [[0,1.5],[1,2.6],[0,3.5],[-1,2.6],[0,1.5]], [['post',1,-.9],['post',1,.9],['post',2],['post',3,-.9],['post',3,.9]], 2.4),
      hole('Shipyard', 4, [[-1,2.5],[0,3.6],[1,2.7],[0,3.3],[2,1.6]], [['spinner',1],['rail',2,.7,.75],['gate',3]]),
      hole('Cape Storm', 5, [[1,1.8],[-1,2.8],[0,3.8],[1,2.8],[-1,2.5]], [['gate',1],['spinner',2],['post',2,2.5],['bank',3,-.8],['rail',3,1,.75]])
    ]
  },
  twilight: {
    name: 'Twilight Park',
    holes: [
      hole('Castle Courtyard', 3, [[0,1.9],[0,2.7],[0,3.85],[0,2.5],[1,2.6]], [['castle',2],['bank',1,-1.5],['bank',3,1.4]]),
      hole('Paris Lights', 2, [[-1,1.7],[0,2.7],[0,3.3],[0,2.6],[1,1.7]], [['tower',2]], 2.1),
      hole('The Presidential Putt', 3, [[0,1.8],[0,1.48],[0,2.05],[0,1.48],[0,1.8]], [['statue',2],['marker',1,-1.1],['marker',1,1.1],['lamp',3,-1.1],['lamp',3,1.1]], 3.25),
      hole('Elephant Parade', 4, [[-2,1.7],[0,3.6],[1,2.8],[0,3.6],[2,1.7]], [['elephant',1,.45],['bank',2,.65],['elephant',3,-.45]]),
      hole('The Giant’s Boot', 3, [[0,2.4],[1,2.7],[0,3.75],[-1,2.7],[0,1.8]], [['boot',2],['bank',1,1.3],['lamp',3,-1.1]], 2.5),
      hole('Lantern Bridge', 2, [[1,1.5],[0,2.1],[0,2.6],[0,1.9],[-1,1.8]], [['bridge',2],['lamp',1,-1.15],['lamp',3,1.15]], 1.9),
      hole('Raptor Run', 4, [[0,2.2],[0,2.9],[0,3.5],[-1,2.7],[0,2.2]], [['raptor',2],['bank',3,.85],['marker',1,-2.25],['marker',1,2.25],['marker',2,-2.9],['marker',2,2.9]]),
      {
        name: 'Riddle of the Sphinx', par: 4, tee: [-3,-3], cup: [1.4,4.6], teeAngle: 90,
        overview: [19,32,14], route: [[-3,-3],[1.85,-2.65],[1.55,-1.2],[1.85,.25],[1.55,3],[1.4,4.6]],
        trees: [[-3.6,1.4],[-2.8,5.7],[5.5,5],[4.7,-5.6]],
        outline: [[-3.95,-4.1],[-3.6,-4.45],[2.95,-4.45],[3.7,-3.7],[3.7,4.85],
          [2.8,5.8],[0,5.8],[-.75,4.85],[-.75,-1.8],[-3.65,-1.8],[-3.95,-2.1]],
        obstacles: [
          { type: 'pyramid', x: 2.25, z: -3, angle: 32*Math.PI/180 },
          { type: 'pyramid', x: 1.06, z: -1.2, angle: 0 },
          { type: 'pyramid', x: 2.42, z: .25, angle: 3*Math.PI/180 },
          { type: 'sphinx', x: 1.55, z: 3 }
        ]
      },
      hole('Royal Procession', 5, [[1,1.9],[0,3.5],[-1,2.9],[0,3.8],[-1,2.4]], [['bridge',1,.4],['spinner',2],['castle',3,-.35]])
    ]
  }
}
