import { SaarasClient } from './saaras.client.js';
import type { SaarasTranscribeInput, SaarasTranscriptionResult } from './saaras.types.js';

export class SaarasService {
  constructor(private readonly client: SaarasClient) {}

  async transcribeAudio(input: SaarasTranscribeInput): Promise<SaarasTranscriptionResult> {
    return this.client.transcribe(input);
  }

  public get endpointUrl(): string {
    return this.client.endpointUrl;
  }

  public get model(): string {
    return this.client.defaultModel;
  }
}
