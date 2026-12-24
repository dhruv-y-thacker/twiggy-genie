// The one place where parts are wired together. Services receive what they need,
// so they never import the database and tests can hand them simple fakes.
import { createCartRepository } from './repositories/cartRepository.js';
import { createCatalogueRepository, withCityCache } from './repositories/catalogueRepository.js';
import { createConfirmationRepository } from './repositories/confirmationRepository.js';
import { createOrderRepository } from './repositories/orderRepository.js';
import { createTokenRepository } from './repositories/tokenRepository.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createCartService } from './services/cartService.js';
import { createCatalogueService } from './services/catalogueService.js';
import { createCheckoutService } from './services/checkoutService.js';
import { createOrderService } from './services/orderService.js';
import { createTokenService } from './services/tokenService.js';
import { createUserService } from './services/userService.js';

const CITY_CACHE_MS = 60_000;

export function buildServices({ stageMs }) {
  const users = createUserRepository();
  const tokens = createTokenRepository();
  const catalogue = withCityCache(createCatalogueRepository(), { ttlMs: CITY_CACHE_MS });

  const carts = createCartRepository();
  const orders = createOrderRepository();
  const cartService = createCartService({ carts, catalogue });

  return {
    cartService,
    checkoutService: createCheckoutService({
      cartService,
      carts,
      confirmations: createConfirmationRepository(),
      orders,
      stageMs,
    }),
    orderService: createOrderService({ orders, stageMs }),
    catalogueService: createCatalogueService({ catalogue }),
    tokenService: createTokenService({ tokens, users }),
    userService: createUserService({ users }),
  };
}
