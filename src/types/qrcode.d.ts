declare module 'qrcode' {
  export function toDataURL(
    text: string,
    options?: { width?: number; margin?: number; errorCorrectionLevel?: string; color?: { dark?: string; light?: string } }
  ): Promise<string>;
  const QRCode: { toDataURL: typeof toDataURL };
  export default QRCode;
}
