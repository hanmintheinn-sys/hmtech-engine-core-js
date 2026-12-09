/**
 * Real Virtual Environment (Pure SI).
 * Computes ideal-gas air density, aerodynamic drag coefficient, gravity vector,
 * workshop floor plane (y = 0 m), and mount pedestal elevation.
 */
export class VirtualEnvironment {
  constructor() {
    this.gravity_m_s2 = 9.80665;
    this.atm_pressure_Pa = 101325.0;
    this.ambient_temp_K = 301.15; // 28 °C
    this.floor_y_m = 0.0;
    this.pedestal_height_m = 0.155;
    this.mount_type = "rubber";
    this.air_R_specific = 287.058; // J/(kg·K)
    this.restitution = 0.24;
    this.floor_friction = 0.82;
  }

  /** Ideal gas air density rho = P / (R * T) [kg/m³] */
  getAirDensityKgM3() {
    return this.atm_pressure_Pa / (this.air_R_specific * Math.max(180, this.ambient_temp_K));
  }

  /** Gravity vector in SI m/s² */
  getGravityVec() {
    return [0, -this.gravity_m_s2, 0];
  }

  /** Simple aerodynamic drag deceleration factor for falling parts */
  getAirDragFactor(dt) {
    const rho = this.getAirDensityKgM3();
    return Math.max(0.5, 1.0 - rho * 0.045 * dt);
  }

  snapshot() {
    return {
      gravity_m_s2: this.gravity_m_s2,
      atm_pressure_Pa: this.atm_pressure_Pa,
      ambient_temp_K: this.ambient_temp_K,
      air_density_kg_m3: Number(this.getAirDensityKgM3().toFixed(4)),
      floor_y_m: this.floor_y_m,
      pedestal_height_m: this.pedestal_height_m,
      mount_type: this.mount_type
    };
  }
}
