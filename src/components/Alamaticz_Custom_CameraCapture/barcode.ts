import BinaryBitmap from '@zxing/library/cjs/core/BinaryBitmap';
import DecodeHintType from '@zxing/library/cjs/core/DecodeHintType';
import RGBLuminanceSource from '@zxing/library/cjs/core/RGBLuminanceSource';
import HybridBinarizer from '@zxing/library/cjs/core/common/HybridBinarizer';
import DataMatrixReader from '@zxing/library/cjs/core/datamatrix/DataMatrixReader';
import Code128Reader from '@zxing/library/cjs/core/oned/Code128Reader';
import Code39Reader from '@zxing/library/cjs/core/oned/Code39Reader';
import MultiFormatUPCEANReader from '@zxing/library/cjs/core/oned/MultiFormatUPCEANReader';
import QRCodeReader from '@zxing/library/cjs/core/qrcode/QRCodeReader';
import BarcodeFormat from '@zxing/library/cjs/core/BarcodeFormat';
import type { Drawable } from './edit';
import { toGray, type GrayImage } from './pixels';

export type ScannedCode = { value: string; format: string };

/** A small copy is fast and hides noise. The larger one finds small codes. */
const SIDES = [800, 1600];
/** Code 39 has no check digit, so a very short result is more likely to be a mistake than a code. */
const MIN_CODE_39 = 4;

const FORMATS: Partial<Record<BarcodeFormat, string>> = {
  [BarcodeFormat.QR_CODE]: 'QR code',
  [BarcodeFormat.DATA_MATRIX]: 'Data Matrix',
  [BarcodeFormat.EAN_13]: 'EAN-13',
  [BarcodeFormat.EAN_8]: 'EAN-8',
  [BarcodeFormat.UPC_A]: 'UPC-A',
  [BarcodeFormat.UPC_E]: 'UPC-E',
  [BarcodeFormat.CODE_128]: 'Code 128',
  [BarcodeFormat.CODE_39]: 'Code 39',
};

const HINTS = new Map<DecodeHintType, unknown>([[DecodeHintType.TRY_HARDER, true]]);

const rotate = ({ data, width, height }: GrayImage): GrayImage => {
  const turned = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) turned[x * height + (height - 1 - y)] = data[y * width + x];
  }
  return { data: turned, width: height, height: width };
};

const scan = (image: GrayImage, linearOnly: boolean): ScannedCode | null => {
  const source = new RGBLuminanceSource(image.data, image.width, image.height);
  const linear = [new MultiFormatUPCEANReader(HINTS), new Code128Reader(), new Code39Reader()];
  const readers = linearOnly ? linear : [new QRCodeReader(), new DataMatrixReader(), ...linear];
  for (const reader of readers) {
    try {
      const result = reader.decode(new BinaryBitmap(new HybridBinarizer(source)), HINTS);
      const value = result.getText();
      const format = result.getBarcodeFormat();
      if (value && !(format === BarcodeFormat.CODE_39 && value.length < MIN_CODE_39)) {
        return { value, format: FORMATS[format] ?? BarcodeFormat[format] };
      }
    } catch {
      // This reader found nothing, so the next one tries
    }
  }
  return null;
};

/** Reads the first QR code or barcode in the image. Runs in the browser, so the image isn't sent anywhere. */
export const readCode = (image: Drawable): ScannedCode | null => {
  const longSide = Math.max(image.width, image.height);
  const sides = SIDES.filter((side, index) => index === 0 || longSide > SIDES[index - 1]);
  for (const side of sides) {
    const gray = toGray(image, side);
    // Square codes can be read at any angle. Striped ones are also tried sideways.
    const code = scan(gray, false) ?? scan(rotate(gray), true);
    if (code) return code;
  }
  return null;
};
