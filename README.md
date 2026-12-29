# Alamaticz Custom Components

Custom components for Pega Constellation, made by Alamaticz.

## Camera Capture

A form field that takes a photo or uploads an image, and saves it to a Pega case. The field saves details such as the date, location and nearest city.

- **Compress:** when an image is over your size limit, the user is asked to compress it to fit
- **Edit:** crop, rotate, flip, add text, and draw arrows, boxes and circles
- **Hide details:** black out or blur faces, number plates or ID numbers
- **Read barcodes and QR codes** and save the value to the case
- **Warn** about blurry or dark photos
- **Match your look:** change button colors and labels, font, border and background in App Studio

![An image ready to save, with its type, size, date, location, nearest place and barcode](https://raw.githubusercontent.com/Alamaticz-Solutions/Alamaticz-Custom-Components/release/25.1/docs/images/review.png)

When an image is over your size limit, the field asks before compressing it:

![A question to compress an image that is over the size limit](https://raw.githubusercontent.com/Alamaticz-Solutions/Alamaticz-Custom-Components/release/25.1/docs/images/compress.png)

**The code is in a separate branch for each Pega version.** Choose yours:

| Pega Infinity | Branch and instructions |
| --- | --- |
| 25.1.x | [release/25.1](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/tree/release/25.1#readme) |
| 24.2 | [release/24.2](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/tree/release/24.2#readme) |
| 24.1 | [release/24.1](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/tree/release/24.1#readme) |

> **Preview, version 0.11.0.** Tested in a browser with a simulated Pega. **Not tested with a real camera, on a phone or inside a real Pega system yet.** Try it in a development environment first. See [what changed](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/releases).

## Help us test

Can you try it on a phone, or in a Pega development system? Follow the [test sheet](TEST-SHEET.md) and tell us what you find. Saving to a real case is the part that most needs testing.

## Help and feedback

- **Problems and ideas:** open a [GitHub issue](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues). Please don't include customer data or server addresses.
- **Security problems:** [report them privately](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/security/advisories/new).

This is a community project. It is not a Pega product, and Pega does not support it.

## Licence

[Apache License 2.0](LICENSE). Camera Capture is based on a component from Pega's [Constellation UI Gallery](https://github.com/pegasystems/constellation-ui-gallery). Each branch has a `NOTICE` file with full credits. Pega packages that you install keep Pega's own licences.
