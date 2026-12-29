export interface LatLon {
  lat: number;
  lon: number;
}

export function formatCoordinates({ lat, lon }: LatLon): string {
  const ns = lat < 0 ? 'S' : 'N';
  const ew = lon < 0 ? 'W' : 'E';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
}
