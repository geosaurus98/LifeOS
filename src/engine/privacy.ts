/**
 * Privacy boundary for optional AI services.
 *
 * Nothing is sent to an AI provider unless the user has explicitly consented
 * for that category of data. Email content is the most sensitive category and
 * is never included without `consent.mail`.
 */
export type AiDataKind = "mail" | "notion" | "tasks";

export interface AiConsent {
  mail: boolean;
  notion: boolean;
  tasks: boolean;
}

export function canSendToAi(kind: AiDataKind, consent: AiConsent): boolean {
  return consent[kind] === true;
}

export interface AiSource {
  kind: AiDataKind;
  label: string;
  text: string;
}

/** Keep only the sources the user has consented to share. */
export function buildAiPayload(sources: readonly AiSource[], consent: AiConsent): { included: AiSource[]; withheld: AiDataKind[] } {
  const included: AiSource[] = [];
  const withheld = new Set<AiDataKind>();
  for (const s of sources) {
    if (canSendToAi(s.kind, consent)) included.push(s);
    else withheld.add(s.kind);
  }
  return { included, withheld: [...withheld] };
}

export interface AiProvider {
  id: string;
  summarise(payload: readonly AiSource[]): Promise<string>;
}
