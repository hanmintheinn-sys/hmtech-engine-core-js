import { FLUID_PROPS } from "./constants.js";
import { clamp } from "./units_adapter.js";

/**
 * Pipe Fluid Dynamics Engine (100% Pure SI: m, Pa, K, m³/s, kg/s, W).
 * Models main oil gallery hydraulics (Vogel viscosity + Hagen-Poiseuille/Darcy-Weisbach),
 * optional oil cooler heat rejection & pressure drop, water jacket coolant circulation,
 * and wet-liner seal failure leak dynamics.
 */
export class PipeDynamicsEngine {
  /** Vogel-type 5W-30 dynamic viscosity mu(T_K) [Pa·s] */
  static oilViscosityPaS(temp_K) {
    const tC = clamp(temp_K - 273.15, -20, 180);
    return 0.0038 * Math.exp(920 / (tC + 95) - 920 / 190);
  }

  /** Solve a single circular pipe segment pressure drop [Pa] & Reynolds number */
  static solvePipeSegment({ length_m, diam_m, flow_m3_s, rho_kg_m3, mu_PaS, roughness_m = 0.000045 }) {
    const d = Math.max(0.002, diam_m);
    const A = Math.PI * (d * 0.5) ** 2;
    const v = Math.abs(flow_m3_s) / A;
    const Re = (rho_kg_m3 * v * d) / Math.max(1e-6, mu_PaS);
    let f = 0.02;
    if (Re < 1) {
      return { v_m_s: 0, Re: 0, regime: "STATIC", dp_Pa: 0 };
    } else if (Re < 2300) {
      f = 64 / Re; // Laminar Hagen-Poiseuille
    } else {
      // Haaland explicit approximation of Colebrook-White turbulent friction factor
      const term = Math.pow((roughness_m / d) / 3.7, 1.11) + 6.9 / Re;
      f = Math.pow(-1.8 * Math.log10(Math.max(1e-9, term)), -2);
    }
    const dp_Pa = f * (length_m / d) * 0.5 * rho_kg_m3 * v * v;
    return { v_m_s: v, Re, regime: Re < 2300 ? "LAMINAR" : "TURBULENT", dp_Pa };
  }

  /**
   * Solve full engine block fluid networks in pure SI.
   */
  static solveBlockFluids({
    omegaCrank_rad_s,
    cylCount,
    galleryLen_m,
    oilDiam_m,
    oilTemp_K,
    coolantTempIn_K,
    coolantPress_Pa,
    hasOilCoolerSocket,
    hasCoolerAttached,
    wetLinerUnsealed,
    crashed
  }) {
    const revPerSec = Math.abs(omegaCrank_rad_s) / (Math.PI * 2);
    const muOil = this.oilViscosityPaS(oilTemp_K);

    // Oil pump positive-displacement flow (m³/s)
    const pumpDisp_m3_rev = (3.5e-6 + cylCount * 1.1e-6);
    const oilFlow_m3_s = Math.max(1e-6, revPerSec * pumpDisp_m3_rev);

    // Oil pump relief-regulated supply pressure [Pa]
    const rawPress_Pa = revPerSec < 1.0 ? 0 : Math.min(5.2e5, Math.max(0.8e5, (revPerSec / 15.0) * 1.95e5 * Math.pow(muOil / 0.010, 0.45)));
    const mainSeg = this.solvePipeSegment({
      length_m: Math.max(0.08, galleryLen_m),
      diam_m: oilDiam_m,
      flow_m3_s: oilFlow_m3_s,
      rho_kg_m3: FLUID_PROPS.oil_5w30.rho_kg_m3,
      mu_PaS: muOil
    });

    // Optional Oil Cooler loop pressure drop & thermal cooling effect
    const coolerActive = hasOilCoolerSocket && hasCoolerAttached;
    const coolerDp_Pa = coolerActive ? (mainSeg.dp_Pa * 0.45 + 0.12e5 * Math.min(1, revPerSec / 30)) : 0;
    const coolerHeat_W = coolerActive ? Math.max(0, (oilTemp_K - coolantTempIn_K) * 140 * Math.min(2.0, revPerSec / 25)) : 0;
    const oilPressRear_Pa = Math.max(0, rawPress_Pa - mainSeg.dp_Pa * 2.5 - coolerDp_Pa);

    // Coolant jacket circulation
    const waterFlow_m3_s = Math.max(5e-6, revPerSec * (11e-6 + cylCount * 3.4e-6));
    const waterSeg = this.solvePipeSegment({
      length_m: Math.max(0.15, galleryLen_m * 1.6),
      diam_m: 0.022,
      flow_m3_s: waterFlow_m3_s,
      rho_kg_m3: FLUID_PROPS.coolant50.rho_kg_m3,
      mu_PaS: FLUID_PROPS.coolant50.mu_PaS
    });

    // Wet liner seal failure / structural crack leak flow (orifice equation Q = Cd * A * sqrt(2*dP/rho))
    const leaking = (wetLinerUnsealed && coolantPress_Pa > 5000) || crashed;
    let leakFlow_m3_s = 0;
    if (leaking) {
      const leakArea_m2 = (crashed ? 1.8e-5 : 8.5e-6) * cylCount;
      leakFlow_m3_s = 0.62 * leakArea_m2 * Math.sqrt((2 * Math.max(1e4, coolantPress_Pa)) / FLUID_PROPS.coolant50.rho_kg_m3);
    }

    return {
      oil: {
        supply_Pa: rawPress_Pa,
        rear_Pa: oilPressRear_Pa,
        flow_m3_s: oilFlow_m3_s,
        velocity_m_s: mainSeg.v_m_s,
        viscosity_PaS: muOil,
        reynolds: mainSeg.Re,
        regime: mainSeg.regime,
        cooler_active: coolerActive,
        cooler_rejection_W: coolerHeat_W
      },
      water: {
        pressure_Pa: coolantPress_Pa,
        flow_m3_s: waterFlow_m3_s,
        velocity_m_s: waterSeg.v_m_s,
        reynolds: waterSeg.Re,
        dp_Pa: waterSeg.dp_Pa,
        leaking,
        leak_m3_s: leakFlow_m3_s
      }
    };
  }
}
