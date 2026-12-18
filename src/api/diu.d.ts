export interface DisneyInternalUse {
  disneyInternalUse01: string;
  disneyInternalUse02: string;
  disneyInternalUse03: string;
}

export default function diu(offerId: string): Promise<DisneyInternalUse>;
