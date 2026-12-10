import { Controller, Get, Header } from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const artifact = join(__dirname, '..', 'release.json');
const release = existsSync(artifact)
  ? (JSON.parse(readFileSync(artifact, 'utf8')) as {
      version: string;
      revision: string | null;
    })
  : {
      version: (
        JSON.parse(
          readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'),
        ) as { version: string }
      ).version,
      revision: null,
    };

@Controller()
export class HealthController {
  @Get('health')
  @Header('Cache-Control', 'no-store')
  health() {
    return {
      status: 'ok',
      service: 'snapbudd-api',
      version: release.version,
      revision: release.revision,
    };
  }

  @Get('v1/health')
  @Header('Cache-Control', 'no-store')
  healthV1() {
    return this.health();
  }
}
