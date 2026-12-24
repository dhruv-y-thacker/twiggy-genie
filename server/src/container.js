// The one place where parts are wired together. Services receive what they need,
// so they never import the database and tests can hand them simple fakes.
import { createCatalogueRepository, withCityCache } from './repositories/catalogueRepository.js';
import { createTokenRepository } from './repositories/tokenRepository.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createCatalogueService } from './services/catalogueService.js';
import { createTokenService } from './services/tokenService.js';
import { createUserService } from './services/userService.js';

const CITY_CACHE_MS = 60_000;

export function buildServices() {
  const users = createUserRepository();
  const tokens = createTokenRepository();
  const catalogue = withCityCache(createCatalogueRepository(), { ttlMs: CITY_CACHE_MS });

  return {
    catalogueService: createCatalogueService({ catalogue }),
    tokenService: createTokenService({ tokens, users }),
    userService: createUserService({ users }),
  };
}
