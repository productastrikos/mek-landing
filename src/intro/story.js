// What the intro says about each dashboard, in tour order (matches PORTALS in config.js).
// `title` may wrap trending terms in <mark>; `hot` are keyword chips under the caption.
// Call-outs are pinned to points in that scene (`p`, world units) and appear in order;
// `lift` is the leader-line length in px, `side` places the label left/right/centre.
// `follow` pins a call-out to a moving object the scene tracks (ship, train, truck…),
// with `p` as the fallback. A call-out with `resolved` flips to that text once the
// scene's fix has passed it (the DCMesh scan, the cold-store door closing).
// Tones: cyan, blue, green, white, red (brand orange), alert (true red).

export const STORY = [
  {
    kicker: 'Smart City Liveability Index',
    title: 'A live <mark>Liveability Index</mark> for every ward of the city',
    hot: ['Smart Cities', 'Air Quality', 'Urban Mobility', 'Citizen Services'],
    callouts: [
      { p: [6, 9.5, -6], tone: 'cyan', lift: 40, side: 'l', title: 'City Liveability Score', sub: '78 / 100 · up 4 this quarter' },
      { p: [8, 2.7, 4], tone: 'alert', lift: 52, side: 'l', title: 'Ward 14 · Air Quality', sub: 'AQI hotspot flagged' },
      { p: [0, 2.5, 0], follow: 'metro', tone: 'blue', lift: 70, side: 'r', title: 'Mobility & Transit', sub: 'Metro & traffic, live' },
      { p: [1.4, 0.4, -2.2], tone: 'green', lift: 30, side: 'r', title: 'Green Cover', sub: 'Parks & tree canopy' },
    ],
  },
  {
    kicker: 'Port Management System',
    title: '<mark>Vessel Traffic</mark>, berths & cargo in one <mark>Digital Twin</mark>',
    hot: ['Smart Port', 'Berth Planning', 'Bulk Cargo', 'Rail Logistics'],
    callouts: [
      { p: [7.4, 3.4, -5.1], follow: 'ship', tone: 'cyan', lift: 46, side: 'l', title: 'Vessel Traffic (VTMS)', sub: 'Bulk carrier inbound · berth 2' },
      { p: [-7, 7.6, -2], tone: 'blue', lift: 60, side: 'c', title: 'Crane Productivity', sub: '32 moves / hr per crane' },
      { p: [8.6, 1.15, 4.7], tone: 'red', lift: 40, side: 'l', title: 'Stockyard Inventory', sub: 'Iron ore & coal, by volume' },
      { p: [0, 1.6, 9.4], follow: 'train', tone: 'green', lift: 34, side: 'r', title: 'Rail Evacuation', sub: 'Export rake loading · live' },
    ],
  },
  {
    kicker: 'Airport Management System',
    title: '<mark>Passenger Flow</mark> & <mark>Air-side Ops</mark> in one view',
    hot: ['Smart Airport', 'A-CDM', 'Baggage', 'Predictive Ops'],
    callouts: [
      { p: [-4, 3.3, -2], tone: 'cyan', lift: 50, side: 'c', title: 'Passenger Flow', sub: 'Queues & dwell times forecast' },
      { p: [-3, 1.8, -11], tone: 'blue', lift: 40, side: 'r', title: 'Baggage Tracking', sub: 'Bag to belt, end to end' },
      { p: [4.6, 2.2, -13.6], tone: 'cyan', lift: 44, side: 'l', title: 'Gate & Stand AI', sub: 'Turnarounds optimized' },
      { p: [0, 2, -18.2], follow: 'plane', tone: 'red', lift: 36, side: 'l', title: 'Air-side Ops', sub: 'Runway slot · wheels-up on time' },
    ],
  },
  {
    kicker: 'Smart Campus Management · Industrial Parks',
    title: 'A connected <mark>Industrial Park</mark>: fleet, docks, energy & security',
    hot: ['Logistics Parks', 'Dock Scheduling', 'Rooftop Solar', 'Perimeter AI'],
    callouts: [
      { p: [-6, 1.9, -1.8], follow: 'truck', tone: 'cyan', lift: 46, side: 'r', title: 'Fleet & Dock Scheduling', sub: 'Dock A-05 auto-assigned' },
      { p: [6.6, 3.1, -5.6], tone: 'green', lift: 40, side: 'l', title: 'Rooftop Solar', sub: '2.4 MWp toward Net Zero' },
      { p: [-13.6, 1.5, -9.4], tone: 'alert', lift: 36, side: 'r', title: 'Perimeter Security', sub: 'AI video · intrusion alerts' },
      { p: [0, 1.0, 9.4], tone: 'blue', lift: 50, side: 'c', title: 'Gate Automation', sub: 'ANPR entry & e-pass' },
    ],
  },
  {
    kicker: 'Mall Management System',
    title: '<mark>Footfall</mark>, tenants & <mark>Smart Parking</mark> on every floor',
    hot: ['Smart Retail', 'Heatmaps', 'Lifts & Escalators', 'HVAC Zones'],
    callouts: [
      { p: [0, 0.3, 0], tone: 'cyan', lift: 70, side: 'c', title: 'Footfall Analytics', sub: '12,480 visitors today · live' },
      { p: [-5.5, 4.6, 1.6], tone: 'red', lift: 40, side: 'r', title: 'Tenant Performance', sub: 'Sales & dwell per store' },
      { p: [5, 0.15, 8.1], tone: 'green', lift: 36, side: 'l', title: 'Smart Parking', sub: '64 bays free · guided entry' },
      { p: [3, 2, 0], follow: 'lift', tone: 'blue', lift: 44, side: 'l', title: 'Lift & Escalator Health', sub: 'Faults predicted, not reported' },
    ],
  },
  {
    kicker: 'Smart Food Manufacturing',
    title: '<mark>Oven Control</mark> & <mark>Food Safety</mark> from silo to pack',
    hot: ['Industry 4.0', 'HACCP', 'Traceability', 'OEE'],
    callouts: [
      { p: [0.8, 4.85, 0], tone: 'red', lift: 46, side: 'c', title: 'Oven Temperature Profile', sub: '4 zones · 230 °C peak, ±1 °C' },
      { p: [-10.6, 5.6, -2.6], tone: 'blue', lift: 40, side: 'r', title: 'Batch Traceability', sub: 'Silo to pack, lot by lot' },
      { p: [6.4, 2.3, 0], tone: 'cyan', lift: 62, side: 'r', title: 'Vision QC', sub: 'Defects rejected in-line' },
      { p: [12.0, 1.7, 0], tone: 'green', lift: 34, side: 'l', title: 'OEE · Line Speed', sub: '92% OEE · 1,200 packs / min' },
    ],
  },
  {
    kicker: 'Cold Storage Management System',
    title: 'A <mark>Temperature Twin</mark> of every chamber, door & dock',
    hot: ['Cold Chain', 'Excursion Alerts', 'Reefer Docks', 'Energy per Pallet'],
    callouts: [
      { p: [-7.9, 4.2, -1.8], tone: 'blue', lift: 44, side: 'r', title: 'Temperature Zones', sub: '−18 °C frozen · +4 °C chilled' },
      { p: [4.8, 2.0, 3.4], tone: 'alert', lift: 54, side: 'l', title: 'Door-open Excursion', sub: 'Dock 2 · +7.8 °C and rising', resolved: { title: 'Excursion Resolved', sub: 'Door closed · back to +4 °C' } },
      { p: [6.4, 1.8, 5.5], follow: 'truck', tone: 'cyan', lift: 36, side: 'r', title: 'Reefer Dock Scheduling', sub: 'Reefer docking · bay 3' },
      { p: [9.2, 2.9, -3.1], tone: 'green', lift: 34, side: 'l', title: 'Compressor Health', sub: 'Vibration & COP, predicted' },
    ],
  },
  {
    kicker: 'Data Center Management System',
    title: '<mark>Predictive Maintenance</mark> & <mark>AI Cooling</mark> for every rack',
    hot: ['Digital Twin', 'PUE', 'AI-ready Capacity', 'Sustainability'],
    callouts: [
      { p: [-1.76, 2.0, 1.66], tone: 'alert', lift: 70, side: 'l', title: 'Thermal Anomaly', sub: 'Rack A-03 · failure predicted', resolved: { title: 'Predictive Maintenance', sub: 'Fixed before failure' } },
      { p: [2.93, 2.35, -1.34], tone: 'alert', lift: 96, side: 'r', title: 'Thermal Anomaly', sub: 'Rack B-07 · hotspot forming', resolved: { title: 'AI Cooling', sub: 'Airflow rebalanced' } },
      { p: [5.72, 2.3, 1.0], tone: 'cyan', lift: 54, side: 'l', title: 'PUE Optimization', sub: 'CRAC setpoints tuned live' },
      { p: [-3.5, 3.55, -2.0], tone: 'blue', lift: 40, side: 'c', title: 'Digital Twin', sub: 'Every rack, live in 3D' },
    ],
  },
];
