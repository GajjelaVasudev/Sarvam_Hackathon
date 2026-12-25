import { config } from '../src/config/env.js';
import { AgentService } from '../src/modules/agent/agent.service.js';
import { SarvamClient } from '../src/modules/sarvam/sarvam.client.js';
import { SarvamError } from '../src/modules/sarvam/sarvam.errors.js';
import { SarvamService } from '../src/modules/sarvam/sarvam.service.js';

async function main(): Promise<void> {
  if (!config.SARVAM_API_KEY) {
    console.error(
      'SARVAM_API_KEY is not set. Add it to apps/backend/.env or your environment before running smoke:sarvam.',
    );
    process.exit(1);
  }

  const client = new SarvamClient({
    apiKey: config.SARVAM_API_KEY,
    baseUrl: config.SARVAM_API_BASE_URL,
    defaultModel: config.SARVAM_MODEL,
    timeoutMs: config.SARVAM_TIMEOUT_MS,
    maxRetries: config.SARVAM_MAX_RETRIES,
  });

  const sarvamService = new SarvamService(client);

  console.log(`Checking Sarvam AI connectivity (${client.defaultModel} @ ${client.chatCompletionsUrl})...`);
  const connectivity = await sarvamService.checkConnectivity();
  console.log('Connectivity result:', JSON.stringify(connectivity, null, 2));

  if (!connectivity.ok) {
    process.exit(1);
  }

  const agentService = new AgentService(sarvamService);
  const sampleIntention =
    'I have been postponing writing my assignment because it feels overwhelming.';

  console.log('\nTesting /api/agent/understand logic with real Sarvam AI...');
  try {
    const understanding = await agentService.understandIntention(sampleIntention);
    console.log('Validated output:', JSON.stringify(understanding, null, 2));
  } catch (err) {
    if (err instanceof SarvamError) {
      console.error(`SarvamError [${err.code}]: ${err.message}`);
    } else {
      console.error('Unexpected error:', err instanceof Error ? err.message : err);
    }
    process.exit(1);
  }
}

main();
