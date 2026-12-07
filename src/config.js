// The eight dashboards, in the order the intro tours them. Point each `url` at the live
// dashboard. `short` names it in the intro's progress strip; `hot` are the trending terms
// shown on its link. Every link opens in a new tab.

export const BRAND = {
  partner: { src: 'brand/mek-peripherals.webp', alt: 'MEK Peripherals' },
  astrikos: { src: 'brand/astrikos-ai.svg', alt: 'Astrikos AI' },
};

// Seconds each dashboard stays on screen when the scene loop runs behind the hub.
export const LOOP_DWELL = 6;

export const PORTALS = [
  { id: 'liveability', title: 'Smart City Liveability Index', short: 'Liveability Index', art: 'city', url: 'https://liveability-index.astrikos.xyz:8443/', hot: ['Urban Analytics', 'Citizen Services'] },
  { id: 'port', title: 'Port Management System', short: 'Smart Port', art: 'crane', url: 'https://vpa.astrikos.xyz:8443/', hot: ['Vessel Traffic', 'Berth Planning'] },
  { id: 'airport', title: 'Airport Management System', short: 'Airport', art: 'airport', url: 'https://airport.astrikos.xyz:8443/', hot: ['Passenger Flow', 'Air-side Ops'] },
  { id: 'campus', title: 'Smart Campus Management', short: 'Smart Campus', art: 'park', url: 'https://hip-poc.astrikos.xyz:8443/', hot: ['Industrial Parks', 'Fleet & Docks'] },
  { id: 'mall', title: 'Mall Management System', short: 'Smart Mall', art: 'mall', url: 'https://mall-dt.astrikos.xyz:8443/', hot: ['Footfall', 'Smart Parking'] },
  { id: 'food', title: 'Smart Food Manufacturing', short: 'Food Manufacturing', art: 'oven', url: 'https://kiln.astrikos.xyz:8443/', hot: ['Oven Control', 'Food Safety'] },
  { id: 'cold', title: 'Cold Storage Management System', short: 'Cold Storage', art: 'cold', url: 'https://coldstorage-dt.astrikos.xyz:8443/', hot: ['Cold Chain', 'Temperature Twin'] },
  { id: 'dcmesh', title: 'Data Center Management System', short: 'Data Center', art: 'rack', url: 'https://dcmesh.astrikos.xyz:8443/', hot: ['Predictive Maintenance', 'Digital Twin'] },
];
