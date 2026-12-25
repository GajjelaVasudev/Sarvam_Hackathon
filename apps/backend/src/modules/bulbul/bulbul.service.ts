import { BulbulClient } from './bulbul.client.js';
import type { BulbulSynthesisResult, BulbulSynthesizeRequest } from './bulbul.types.js';

export class BulbulService {
  constructor(private readonly client: BulbulClient) {}

  async synthesizeSpeech(request: BulbulSynthesizeRequest): Promise<BulbulSynthesisResult> {
    return this.client.synthesize(request);
  }

  public get endpointUrl(): string {
    return this.client.endpointUrl;
  }

  public get model(): string {
    return this.client.defaultModel;
  }
}
