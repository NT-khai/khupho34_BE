import { NestFactory } from '@nestjs/core';
import { AppModule, ObserveInstrument } from './app.module.js';
import { getFrontendOrigins, getPort } from './environment.js';

async function bootstrap() {
  const frontendOrigins = getFrontendOrigins();
  const port = getPort();
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });
  app.enableCors({ origin: frontendOrigins, credentials: true });
  await app.listen(port);
}
await bootstrap();
