import type { Transition } from 'motion/react';
import { DURATION, EASE_SMOOTH_OUT, springFromResponse } from './motion.ts';

/** Lively spring for opening the weather drawer with subtle organic settle. */
export const WEATHER_EXPAND_SPRING = springFromResponse(0.4, 0.78);

/** Near-critically damped spring for closing so height never overshoots below zero. */
export const WEATHER_COLLAPSE_SPRING = springFromResponse(0.28, 0.96);

/** Gentle inner spring for staggered forecast and controls reveal. */
export const WEATHER_CONTENT_SPRING = springFromResponse(0.36, 0.8);

export const WEATHER_ENTER_OPACITY: Transition = {
  duration: DURATION.fast,
  ease: EASE_SMOOTH_OUT,
};

export const WEATHER_EXIT_OPACITY: Transition = {
  duration: DURATION.quick,
  ease: EASE_SMOOTH_OUT,
};

export const INSTANT_TRANSITION: Transition = { duration: 0 };

/**
 * Computes coordinated entry/exit spring motion props for the weather widget
 * shell, expanding details panel, staggered inner sections, and adjacent globe
 * button. All motion collapses cleanly to instant state changes when
 * `reducedMotion` is enabled.
 */
export function getWeatherPanelMotion(expanded: boolean, reducedMotion: boolean) {
  if (reducedMotion) {
    return {
      panelTransition: INSTANT_TRANSITION,
      caretTransition: INSTANT_TRANSITION,
      detailsInitial: { opacity: 0 },
      detailsAnimate: { opacity: 1, transition: INSTANT_TRANSITION },
      detailsExit: { opacity: 0, transition: INSTANT_TRANSITION },
      forecastInitial: false as const,
      forecastAnimate: { opacity: 1, y: 0, scale: 1, transition: INSTANT_TRANSITION },
      forecastExit: { opacity: 0, transition: INSTANT_TRANSITION },
      controlsInitial: false as const,
      controlsAnimate: { opacity: 1, y: 0, scale: 1, transition: INSTANT_TRANSITION },
      controlsExit: { opacity: 0, transition: INSTANT_TRANSITION },
      globeLayout: false as const,
    };
  }

  const shellSpring = expanded ? WEATHER_EXPAND_SPRING : WEATHER_COLLAPSE_SPRING;

  return {
    panelTransition: shellSpring,
    caretTransition: shellSpring,
    detailsInitial: { height: 0, opacity: 0, y: -10, scale: 0.96 },
    detailsAnimate: {
      height: 'auto',
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        height: WEATHER_EXPAND_SPRING,
        y: WEATHER_EXPAND_SPRING,
        scale: WEATHER_EXPAND_SPRING,
        opacity: WEATHER_ENTER_OPACITY,
      },
    },
    detailsExit: {
      height: 0,
      opacity: 0,
      y: -8,
      scale: 0.96,
      transition: {
        height: WEATHER_COLLAPSE_SPRING,
        y: WEATHER_COLLAPSE_SPRING,
        scale: WEATHER_COLLAPSE_SPRING,
        opacity: WEATHER_EXIT_OPACITY,
      },
    },
    forecastInitial: { opacity: 0, y: -6, scale: 0.98 },
    forecastAnimate: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        ...WEATHER_CONTENT_SPRING,
        delay: 0.04,
        opacity: { ...WEATHER_ENTER_OPACITY, delay: 0.02 },
      },
    },
    forecastExit: {
      opacity: 0,
      y: -4,
      scale: 0.98,
      transition: {
        y: WEATHER_COLLAPSE_SPRING,
        scale: WEATHER_COLLAPSE_SPRING,
        opacity: { duration: DURATION.micro, ease: EASE_SMOOTH_OUT },
      },
    },
    controlsInitial: { opacity: 0, y: 10, scale: 0.985 },
    controlsAnimate: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        ...WEATHER_CONTENT_SPRING,
        delay: 0.08,
        opacity: { ...WEATHER_ENTER_OPACITY, delay: 0.05 },
      },
    },
    controlsExit: {
      opacity: 0,
      y: -6,
      scale: 0.98,
      transition: {
        y: WEATHER_COLLAPSE_SPRING,
        scale: WEATHER_COLLAPSE_SPRING,
        opacity: { duration: DURATION.micro, ease: EASE_SMOOTH_OUT },
      },
    },
    globeLayout: 'position' as const,
  };
}
