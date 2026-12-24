// The views outside the windows (assets/outside), as data URLs. A file of its own beside the panel and the card (build.ts),
// loaded once somebody steps inside (outside-view.ts).
import city from '../../assets/outside/city.webp';
import cityLights from '../../assets/outside/city-lights.webp';
import garden from '../../assets/outside/garden.webp';
import gardenLights from '../../assets/outside/garden-lights.webp';

export const OUTSIDE_PICTURES = {
  city: {view: city, lights: cityLights},
  garden: {view: garden, lights: gardenLights},
};
