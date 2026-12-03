export type Matrix = number[][];

export interface SatelliteMatrices {
  ir: Matrix;           // brightness temperature proxy, K
  microwave: Matrix;    // brightness / rain proxy
  wind: Matrix;         // surface wind proxy, knots
  water_vapor?: Matrix; // moisture proxy
}

export type ChannelName = 'ir' | 'microwave' | 'wind' | 'water_vapor';

export interface Features {
  ir_mean: number; ir_min: number; ir_max: number;
  mw_mean: number;
  wind_max: number; wind_mean: number; wind_center_mean: number;
  symmetry_score: number; gradient_energy: number; center_edge_contrast: number;
}

export interface Classification {
  stage: number;
  stage_name: string;
  confidence: number;
  probabilities: number[];
  raw_scores: number[];
  features: Features;
  t_number: number;
}

export interface ForecastPoint {
  hours: number;
  lat: number; lon: number;
  wind_kt: number; wind_kmh: number; pressure_hpa: number;
  stage: number; stage_name: string;
  uncertainty_km: number;
  approach: string | null;
}

export interface NearestCoast { name: string; distance_km: number; eta_hours: number | null; }

export interface SimulationParams {
  seed: number;
  stage: number;
  name?: string;
  lat?: number; lon?: number;
  heading?: number; speed_kmh?: number;
  forceEye?: boolean;
  sst_c?: number;        // recorded only: not used by the numerical model
  shear_kt?: number;     // recorded only: not used by the numerical model
}

export interface CycloneEvent {
  id: string;
  name: string;
  basin: string;
  seed: number;
  timestamp: string;
  simulated: true;
  lat: number; lon: number;
  wind_kt: number; wind_kmh: number; pressure_hpa: number;
  heading: number; speed_kmh: number;
  rmw_km: number;
  true_stage: number;
  stage: number; stage_name: string;
  confidence: number;
  probabilities: number[];
  t_number: number; ci_number: number;
  has_eye: boolean;
  nearest_coast: NearestCoast;
  forecast: ForecastPoint[];
  thumbnails?: Partial<Record<ChannelName, string>>;
  matrices?: SatelliteMatrices;
  features?: Features;
}
