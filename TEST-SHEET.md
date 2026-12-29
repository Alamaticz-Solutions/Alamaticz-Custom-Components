# Camera Capture 0.11.0: test sheet

**Tester:** ____________  **Date:** ____________

**Pega version:** ☐ 25.1 ☐ 24.2 ☐ 24.1  **Exact build:** ____________

Mark each test **P** (pass), **F** (fail) or **N** (not tested). For a fail, fill in the table at the end.

**Before you start**
- Use a **development** system and made-up data. Don't use real passports or customer photos.
- Fill in one sheet per Pega version. A pass on one version doesn't count for another.
- Parts B to D need Pega. **Phones must use the HTTPS Pega address:** the camera doesn't work on a plain `http://` page.

**Send us your results:** open a [GitHub issue](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues/new) with your Pega version, the device and browser, and the test numbers that passed or failed. Issues are **public**, so leave out names, server addresses and case data.

## A. Quick check on a laptop (no Pega)

Download your version with the steps in its README, start the demo with `npm run start`, then open `http://localhost:6006` and choose **With Location**.

| # | Do this | Expect | P/F/N |
| --- | --- | --- | --- |
| A1 | Select **Open camera**, allow it, then **Take photo** | A clear photo. The camera light goes off. | |
| A2 | Open the camera, but **block** it in the browser | A message says you can choose an image instead | |
| A3 | Crop, add text, then **Use this image** | Values appear under "Simulated case data" | |
| A4 | **Rotate** a photo, then **Draw** an arrow on it | The arrow stays on the same spot if you rotate again | |
| A5 | **Hide details:** black out a face or number, then use the image | The hidden part can't be seen in the saved image | |
| A6 | Take a photo while moving the camera quickly | A message says the image looks blurry | |
| A7 | Choose the **Read Barcode** story and photograph a product barcode | The number matches the one printed on the product | |
| A8 | Choose the **Custom Look** story and change colors and labels under Controls | The field changes. Text stays easy to read. | |
| A9 | Choose the **Small Limit** story and upload a photo over 200 KB | It shows the photo's size and the limit. **Use this image** is off until you compress. | |
| A10 | Select **Compress to 200 KB** | The new size is 200 KB or less, and the photo still looks right | |

## B. Set up and publish in Pega

Follow "Install it in Pega" in the [README for your version](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components).

| # | Do this | Expect | P/F/N |
| --- | --- | --- | --- |
| B1 | Run `npm run authenticate` | "Authenticated successfully" | |
| B2 | Run `npm run publish` | "Success" | |
| B3 | In App Studio, open a Text field on a form and look at **Display as** | **Camera capture** is listed | |
| B4 | Under **Appearance**, set **Main button color** to `#0F6B4F` and **Border** to Solid | The form shows a green button and a border | |
| B5 | Under **Button labels**, change **Open camera** | The form shows your text | |

**Set up the form for the tests below**
- Use a step **after** the case is created.
- Add these properties to the **same view** and enter their names in the field's settings:

| Property | Type | Setting |
| --- | --- | --- |
| `ImageWidth` | Integer | Width |
| `ImageTakenOn` | Date & time | Taken on |
| `ImagePlace` | Text | Nearest place |
| `ImageEdited` | True/False | Edited |
| `ImageAttachmentID` | Text | Attachment ID |
| `ImageBarcode` | Text | Barcode value |
| `ImageQuality` | Text | Image quality |
| `ImageMetadataJSON` | Text | All metadata as JSON |

- Turn on **Capture location**, **Read a barcode or QR code** and **Required**. Leave the other settings as they are.

## C. Saving to a case (most important)

| # | Do this | Expect | P/F/N |
| --- | --- | --- | --- |
| C1 | Submit without an image | Blocked, with a message | |
| C2 | Upload a photo, select **Use this image**, then submit | The image opens from the case attachments | |
| C3 | Look at the properties on the case | All eight have the right values. `ImageBarcode` is empty if the photo has no barcode. | |
| C4 | Hide `ImageWidth` on the view and repeat C2 | `ImageWidth` still saves | |
| C5 | Go back to the step | The saved file name shows, with **Replace** and **Remove** | |
| C6 | **Replace** the image, then submit | Only the new attachment is on the case | |
| C7 | **Remove** the image | The attachment is gone and the properties are empty | |
| C8 | Select **Use this image**, then leave without submitting | Write down what happens. The attachment is expected to stay on the case. | |
| C9 | Open the case in a read-only view | Only the file name shows, with no camera or upload | |
| C10 | Repeat C2 as a **normal user**, not a developer | Same result as C2 | |
| C11 | Ask your administrator for Pega's attachment limit. Set **Maximum file size (KB)** higher than that, and upload a photo over Pega's limit. | The question names Pega's limit, not yours. After compressing, the photo saves. | |

## D. Phones

Test on the same Pega form. Add a column if you test the Pega mobile app too.

| # | Do this | Expect | Android | iPhone |
| --- | --- | --- | --- | --- |
| | **Phone model and browser** | | | |
| D1 | Open the camera | The **rear** camera opens | | |
| D2 | Take a photo held upright, then sideways | Both are the right way up | | |
| D3 | Allow location | **Nearest place** names a nearby city | | |
| D4 | Refuse location | The photo still saves, with no place | | |
| D5 | Upload a normal photo from the gallery | It saves. If it is over 2 MB, you are asked to compress it first. | | |
| D6 | Look at the date and place for D5 | Correct, or "Not available". Write down which. | | |
| D7 | Crop and move the text with your finger | Smooth, and the page doesn't scroll | | |
| D8 | Select **Switch camera** twice | It changes to the front camera and back | | |
| D9 | Photograph a QR code and a product barcode | Both values are right. Write down the distance if one is missed. | | |
| D10 | Hide a detail and draw a circle with your finger | Smooth, and the page doesn't scroll | | |
| D11 | iPhone only: upload an original HEIC photo | It saves, or a message asks for JPEG or PNG | n/a | |

## E. If you have time

| # | Do this | Expect | P/F/N |
| --- | --- | --- | --- |
| E1 | Upload a PDF renamed to `.jpg` | A message says it isn't a supported image | |
| E2 | Turn off the network, then select **Use this image** | A clear message. It works again once you reconnect. | |
| E3 | Use only the keyboard to upload, crop, rotate, hide, draw, add text and save | Everything can be reached | |
| E4 | Try it with a screen reader | Buttons, progress and errors are read out | |
| E5 | Try it in Safari and Firefox on a computer | Same as in Chrome or Edge | |

## Problems found

| Test # | Device and browser | What happened | Screenshot? |
| --- | --- | --- | --- |
| | | | |
| | | | |
| | | | |

If the field shows an error or stays blank in Pega, press F12, open **Console**, and copy the red text. **Remove server addresses, names and case data before you share anything.**

## Result

☐ **Ready for 1.0.0 on this Pega version:** everything in B, C and D passed, and any problems are accepted.
☐ **Not ready.** Fix first: ____________________________________

**Signed:** ____________
