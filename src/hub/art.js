// Looping wireframe micro-animations shown inside each portal card (200×120 box).
// Shapes under `.wire` are line art that redraws itself when the card is hovered.

const svg = (name, body) =>
  `<svg class="art art-${name}" viewBox="0 0 200 120" preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false">${body}</svg>`;

const f1 = (n) => n.toFixed(1);

export const ART = {
  // DCMesh: blinking rack LEDs; one node runs hot until the scan line passes it.
  rack() {
    let units = '', leds = '';
    [36, 82, 128].forEach((x, r) => {
      for (let k = 0; k < 9; k++) {
        const y = 24 + k * 9.4;
        units += `<path d="M${x + 4} ${f1(y)}h30"/>`;
        if (r !== 1 || k !== 2) leds += `<circle class="led" cx="${x + 31}" cy="${f1(y + 4.4)}" r="1.3" style="--d:${(((r * 9 + k) * 0.37) % 2.4).toFixed(2)}s"/>`;
      }
    });
    return svg('rack', `
      <g class="wire"><rect x="36" y="16" width="38" height="92"/><rect x="82" y="16" width="38" height="92"/><rect x="128" y="16" width="38" height="92"/><path d="M24 108H178"/></g>
      <g class="wire thin">${units}</g>
      <g class="leds">${leds}</g>
      <circle class="led-hot" cx="113" cy="47.2" r="2.4"/>
      <rect class="scan" x="30" y="14" width="142" height="1.4"/>`);
  },

  // Port: ship-to-shore crane trolley shuttling a container.
  crane() {
    let truss = 'M22 36';
    for (let x = 22; x < 186; x += 8) truss += `L${x + 4} 30L${x + 8} 36`;
    return svg('crane', `
      <g class="wire">
        <path d="M54 104V38M80 104V38M50 38H84M54 66H80M54 66L80 38"/>
        <path d="M58 38L67 10L76 38"/>
        <path d="M22 30H186M22 36H186M22 30V36M186 30V36"/>
        <path d="M67 10L182 30M67 10L26 30"/>
        <rect x="30" y="22" width="16" height="8"/>
        <path d="M0 104H104"/>
        <path d="M104 104H196L190 114H110Z"/>
        <rect x="118" y="94" width="20" height="10"/><rect x="140" y="94" width="20" height="10"/><rect x="162" y="94" width="20" height="10"/><rect x="140" y="84" width="20" height="10"/>
      </g>
      <g class="wire thin"><path d="${truss}"/></g>
      <path class="water" d="M-20 117q5-3 10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0t10 0"/>
      <g class="trolley">
        <rect class="cab" x="122" y="36" width="14" height="5"/>
        <path class="hoist" d="M126 41V72M132 41V72"/>
        <rect class="load" x="117" y="72" width="24" height="10"/>
      </g>`);
  },

  // Airport: radar sweep, tower, and an aircraft departing the runway.
  airport() {
    const route = 'M100 110C100 88 112 60 150 38S214 4 240 -6';
    return svg('airport', `
      <g class="wire">
        <path d="M44 114L92 66M156 114L108 66M92 66H108M10 114H196"/>
        <path d="M168 112V60M162 60H174L178 50H158ZM160 50L163 44H173L176 50"/>
        <circle cx="40" cy="34" r="20"/><circle cx="40" cy="34" r="11"/>
      </g>
      <g class="wire thin"><path d="M100 110V104M100 98V93M100 88V84M100 80V77M100 74V72M40 14V54M20 34H60"/></g>
      <g class="radar"><path class="sweep" d="M40 34L40 14A20 20 0 0 1 54.1 19.9Z"/><path class="beam" d="M40 34V14"/></g>
      <g class="plane"><path d="M-9 0H9M9 0L6-1.6M9 0L6 1.6M2 0L-3-8M2 0L-3 8M-6 0L-9-3.5M-6 0L-9 3.5"/><animateMotion dur="5s" repeatCount="indefinite" rotate="auto" path="${route}"/></g>`);
  },

  // Liveability Index: a score gauge filling to 78 beside a skyline with a pinging sensor.
  city() {
    const blds = [[94, 58, 18, 50], [114, 34, 20, 74], [136, 50, 18, 58], [156, 24, 18, 84], [176, 64, 16, 44]];
    let wins = '';
    blds.forEach(([x, y, w, h], i) => {
      for (let yy = y + 8; yy < y + h - 4; yy += 10) wins += `<path d="M${x + 4} ${yy}H${x + w - 4}"/>`;
    });
    const R = 28, cx = 46, cy = 74;
    const arc = `M${cx - R} ${cy}A${R} ${R} 0 0 1 ${cx + R} ${cy}`;
    return svg('city', `
      <g class="wire">${blds.map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`).join('')}<path d="M6 108H196M165 24V12"/></g>
      <g class="wire thin">${wins}</g>
      <path class="gauge-base" d="${arc}"/>
      <path class="gauge" pathLength="1" d="${arc}"/>
      <g class="needle"><path d="M${cx} ${cy}V${cy - R + 7}"/></g>
      <circle class="gauge-hub" cx="${cx}" cy="${cy}" r="3"/>
      <text class="gauge-num" x="${cx}" y="${cy + 22}">78</text>
      <circle class="ping" cx="165" cy="12" r="3"/><circle class="ping p2" cx="165" cy="12" r="3"/>`);
  },

  // Industrial park: a solar-roofed warehouse, a truck pulling up to the docks.
  park() {
    let doors = '', sun = '';
    [44, 68, 92, 116, 140].forEach((x) => (doors += `<rect x="${x}" y="80" width="16" height="22"/>`));
    [[52, 57], [80, 50], [120, 50], [148, 57]].forEach(([x, y], i) => (sun += `<circle cx="${x}" cy="${y}" r="1.8" style="--d:${(i * 0.45).toFixed(2)}s"/>`));
    return svg('park', `
      <g class="wire"><path d="M26 64L100 42L174 64"/><rect x="30" y="64" width="140" height="38"/><path d="M4 112H196"/></g>
      <g class="wire thin"><path d="M40 61L88 47M48 63L96 49M112 47L160 61M104 49L152 63"/>${doors}</g>
      <g class="sun">${sun}</g>
      <circle class="dock" cx="132" cy="76" r="2.2"/>
      <g class="truck"><g class="wire"><rect x="0" y="94" width="34" height="14"/><path d="M34 98H42L45 102V108H34"/></g><circle class="lamp" cx="45" cy="104" r="1.4"/></g>`);
  },

  // Mall: three floors around an atrium, riders on the escalators, a lift on the move.
  mall() {
    let shops = '', i = 0;
    for (const y of [32, 60, 88]) for (const x of [26, 44, 62, 126, 144, 162]) shops += `<rect x="${x}" y="${y}" width="12" height="14" style="--d:${((i++ * 0.61) % 3).toFixed(2)}s"/>`;
    return svg('mall', `
      <g class="wire"><rect x="20" y="24" width="160" height="84"/><path d="M20 52H80M120 52H180M20 80H80M120 80H180M4 108H196M80 24V108M120 24V108"/><path d="M72 24Q100 2 128 24"/></g>
      <g class="wire thin"><path d="M84 106L110 80M84 78L110 52M114 24V108"/></g>
      <g class="shops">${shops}</g>
      <rect class="lift" x="112" y="94" width="5" height="9"/>
      <circle class="rider" r="2"><animateMotion dur="2.4s" repeatCount="indefinite" path="M84 104L110 78"/></circle>
      <circle class="rider" r="2"><animateMotion dur="2.4s" begin="-1.2s" repeatCount="indefinite" path="M84 76L110 50"/></circle>`);
  },

  // Food manufacturing: products bake their way through a tunnel oven, heat rising.
  oven() {
    let items = '', rollers = '', heat = '';
    for (let k = 0; k < 4; k++) items += `<rect class="item" x="-16" y="80" width="12" height="7" rx="2" style="--d:${-k * 1.5}s"/>`;
    for (let x = 14; x <= 190; x += 14) rollers += `<circle cx="${x}" cy="94" r="2.5"/>`;
    [70, 100, 130].forEach((x, k) => (heat += `<path d="M${x} 40q3-4 0-8t0-8t0-8" style="--d:${(-k * 0.5).toFixed(2)}s"/>`));
    return svg('oven', `
      <g class="wire"><rect x="40" y="56" width="120" height="32" rx="2"/><path d="M6 89H194M6 99H194M26 99V112M100 99V112M174 99V112"/><rect x="66" y="44" width="8" height="12"/><rect x="96" y="44" width="8" height="12"/><rect x="126" y="44" width="8" height="12"/></g>
      <g class="wire thin"><path d="M70 56V88M100 56V88M130 56V88"/>${rollers}</g>
      <g class="zones"><rect x="44" y="61" width="22" height="14"/><rect x="74" y="61" width="22" height="14" style="--d:.3s"/><rect x="104" y="61" width="22" height="14" style="--d:.6s"/><rect x="134" y="61" width="22" height="14" style="--d:.9s"/></g>
      <g class="items">${items}</g>
      <g class="heat">${heat}</g>`);
  },

  // Cold storage: stocked racks, a spinning snowflake and a thermometer that spikes and recovers.
  cold() {
    let pallets = '', snow = '';
    for (const y of [36, 62, 88]) for (const x of [22, 60]) pallets += `<rect x="${x}" y="${y}" width="30" height="16"/>`;
    for (let k = 0; k < 6; k++) snow += `<circle cx="${104 + ((k * 23) % 36)}" cy="14" r="1.4" style="--d:${(-k * 0.55).toFixed(2)}s"/>`;
    return svg('cold', `
      <g class="wire"><rect x="18" y="28" width="76" height="80"/><path d="M18 54H94M18 80H94M56 28V108M4 108H196"/><rect x="150" y="16" width="12" height="76" rx="6"/><circle cx="156" cy="100" r="9"/></g>
      <g class="wire thin">${pallets}<path d="M166 30H172M166 46H172M166 62H172M166 78H172"/></g>
      <g transform="translate(122 58)"><g class="flake"><g class="wire"><path d="M0-15V15M-13-7.5L13 7.5M-13 7.5L13-7.5M-4-12L0-8L4-12M-4 12L0 8L4 12"/></g></g></g>
      <rect class="merc" x="153.5" y="36" width="5" height="60" rx="2.5"/>
      <circle class="bulb" cx="156" cy="100" r="6"/>
      <g class="snow">${snow}</g>`);
  },
};
