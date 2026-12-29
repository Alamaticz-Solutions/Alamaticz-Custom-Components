# Camera Capture for Pega Constellation

A form field for Pega Constellation. The user takes a photo or uploads an image, edits it, and saves it to the case as an attachment. The field also saves the image details, such as the date, location and nearest city.

> **Preview, version 0.11.0.** The component has been tested in a browser with a simulated Pega. **It has not been tested inside a real Pega system yet.** Try it in a development environment first, and please [report what you find](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues).

![An image ready to save, with its type, size, date, location, nearest place and barcode](docs/images/review.png)

## Choose the right branch

Each Pega version needs its own branch. **This branch is for Pega 24.1.**

| Pega Infinity | Branch         | Node.js                |
| ------------- | -------------- | ---------------------- |
| 25.1.x        | `release/25.1` | 24.4.1 or later (24.x) |
| 24.2          | `release/24.2` | 18 or 20               |
| 24.1          | `release/24.1` | 18 or 20               |

Pega '26 is not supported yet.

## What it does

- **Camera or upload.** Uses the rear or front camera, or accepts a JPEG, PNG, WebP or HEIC file.
- **Editing.** Crop, rotate, flip, add text, and draw arrows, boxes and circles. Works with a mouse, touch or keyboard.
- **Hide details.** Blacks out or blurs faces, number plates or ID numbers. The hidden part is removed from the saved image.
- **Barcodes.** Reads a QR code, Data Matrix, EAN, UPC, Code 128 or Code 39 in the image and saves its value.
- **Photo check.** Warns when an image looks blurry or dark.
- **Your own look.** Change the button colors and labels, font, border and background in App Studio.
- **Compression.** When an image is over your limit, offers to compress it to fit, and says so if it can't.
- **Metadata.** Saves details to separate case properties, to one JSON property, or to both.
- **Place name.** Turns coordinates into the nearest city, such as `Chennai, India`. This happens inside the browser, so the location is not sent to a map service.
- **Accessible.** Labels, keyboard control and status messages for screen readers.

| Compress an image over the limit                                                         | Hide details                                                                           |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| ![A question to compress an image that is over the size limit](docs/images/compress.png) | ![Blacking out a name on an image](docs/images/hide.png)                               |
| **Crop**                                                                                 | **Draw**                                                                               |
| ![Cropping an image](docs/images/crop.png)                                               | ![Drawing an arrow on an image](docs/images/draw.png)                                  |
| **Add text**                                                                             | **Your own look**                                                                      |
| ![Adding text to an image](docs/images/text.png)                                         | ![The field with its own colors, font, border and button labels](docs/images/look.png) |

## Try it without Pega

```shell
git clone --branch release/24.1 https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components.git
cd Alamaticz-Custom-Components
npm install
npm run start
```

Open `http://localhost:6006`. The camera, editing and compression are real. Saving is simulated, and nothing leaves your browser.

## Install it in Pega

You need an unlocked ruleset version that is **not** a branch ruleset, and an operator who can publish to it.

1. Clone the branch and run `npm install`, as above.
2. Copy Pega's `keys` folder into the project. The builder needs it for the login step.

   ```shell
   cp -r node_modules/@pega/custom-dx-components/src/tasks/init/template/keys ./keys
   ```

3. In Pega, check that the `DX-ComponentDev` OAuth 2.0 client registration exists. If not, import `keys/DX-ComponentDev.zip`. See [Pega's login guide](https://docs.pega.com/bundle/constellation-dx-components/page/constellation-dx-components/custom-components/authenticate-user.html).
4. In `tasks.config.json`, set `server` (it ends in `/prweb`), `clientId`, `rulesetName` and `rulesetVersion`. **Don't commit your own values or any password.**
5. Log in. A browser window opens.

   ```shell
   npm run authenticate
   ```

6. Publish.

```shell
npm run publish
```

Choose `Alamaticz_Custom_CameraCapture`, then enter your ruleset name and version. Answer **No** to the development build question for normal use.

> Pega's builder does not check the server's security certificate, and it stores your login token inside `node_modules`. Publish from a network you trust, and don't share that folder.

## Set it up in App Studio

1. Add a **Text** field to your form. It stores the file name of the saved image.
2. Open its settings and set **Display as** to **Camera capture**.
3. Create the metadata properties you want, add them to **the same view**, and enter their names in the settings. They can be hidden.
4. Put the form on a step **after** the case is created. Before that, there is no case to attach the image to.

### Main settings

| Setting                                                    | Default | Notes                                                              |
| ---------------------------------------------------------- | ------- | ------------------------------------------------------------------ |
| Allow camera, Allow upload                                 | On      |                                                                    |
| Preferred camera                                           | Rear    |                                                                    |
| Maximum file size (KB)                                     | 2048    | For 100 MB, enter 102400. The Pega limit is used if it is lower    |
| Compress images over the limit                             | On      | Keeps the long side at 1000 pixels or more, so text stays readable |
| Allow switching cameras                                    | On      | The button shows only when the device has more than one camera     |
| Warn about blurry or dark images                           | On      | Only a warning. The user can still save the image                  |
| Ask before compressing                                     | On      | Off compresses without asking                                      |
| Read a barcode or QR code                                  | **Off** | Enter a property for the value under Metadata properties           |
| Allow crop, rotate and flip, hiding details, drawing, text | On      | Consider turning them all off for identity documents               |
| Capture location                                           | **Off** | Personal data. Also controls the place name                        |
| Attachment category                                        | `File`  |                                                                    |

### Appearance

Enter colors as hex codes such as `#0B5FFF`. A blank or invalid value keeps the Pega theme.

| Setting                                                  | What it changes                                                        |
| -------------------------------------------------------- | ---------------------------------------------------------------------- |
| Main button color, Other buttons color                   | Button backgrounds. Black or white text is chosen to stay readable     |
| Main button text color, Other buttons text color         | Only if you want a different text color. Check that it is easy to read |
| Button shape, Button position                            | Square, rounded or pill; start, center, end or full width              |
| Font, Other font name                                    | A listed font, or any font that your Pega page already loads           |
| Text size, Text color inside the frame                   |                                                                        |
| Border, width, color, Corner roundness, Background color | A frame around the field. The field label stays outside it             |

Under **Button labels** you can replace the text of 14 buttons and labels, such as "Open camera" with "Scan the tag".

### Metadata

| Value                                                               | Property type                      |
| ------------------------------------------------------------------- | ---------------------------------- |
| Source, file type, text on the image, location source, device model | Text                               |
| Nearest place, attachment ID, barcode value, barcode type           | Text                               |
| Image quality: `Good`, `Blurry`, `Dark` or `Blurry and dark`        | Text                               |
| Original size, saved size (KB), latitude, longitude                 | Decimal                            |
| Width, height                                                       | Integer                            |
| Edited                                                              | True/False                         |
| Taken on                                                            | Date & time                        |
| All metadata as JSON                                                | Text, with no short maximum length |

Set up the **attachment ID** property if users may replace or remove an image. Without it, the old image stays on the case.

## Privacy and limits

- **A photo can contain a hidden location.** An image that is not edited or compressed is saved exactly as it is, including any GPS data inside the file, **even when Capture location is off**. Edited and compressed images lose that data.
- **Hiding details is only as good as the user.** Black out is the safest choice for numbers and text. Ask users to check that everything is covered before they save.
- **A barcode is untrusted text.** Anyone can print one. Check the value in your case before you act on it. The field never turns it into a link.
- **Barcode reading can miss a code** that is small, blurred or badly lit. It reads the image after editing, so a hidden or cropped code is not saved. If there are several codes, only one is saved.
- **The photo check is a hint.** It can miss a poor photo, or warn about a good one.
- **Metadata is not proof.** Anyone can change the data in a photo or the clock of a device.
- **Location is often missing.** The user can refuse it, and many phones and apps remove it from photos.
- **Very large photos need memory.** In a test on a computer, a 200 MB photo took about 6 seconds to open and 12 to compress. A phone may not manage it. Pega's own attachment limit must also allow the size you set.
- **The place name is approximate.** It names the nearest city in a list of about 11,700, not a street or village. In a check against known towns, the country was right for 94.6% worldwide, wrong for 1.9% and blank for the rest.
- **Date taken** assumes the user's own time zone when the photo doesn't record one. The JSON keeps the original time.
- An image is attached as soon as the user selects **Use this image**. If they then leave without submitting, it stays on the case.
- Your site must allow the camera. A `Permissions-Policy` header, or a page that embeds Pega, can block it.

## What has been tested

| Tested                                                              | Not tested yet                                   |
| ------------------------------------------------------------------- | ------------------------------------------------ |
| Automated tests, code checks and a build with Pega's own builder    | Publishing to Pega and choosing it in App Studio |
| Upload, all editing, compression and metadata in a Chromium browser | Saving to a real case, and required-field checks |
| Camera and camera switching, with simulated video streams           | A physical camera, phones, Safari and Firefox    |
| Automated accessibility scan, and a 320 pixel wide screen           | Screen readers                                   |
| JPEG and PNG                                                        | HEIC and WebP files                              |
| Barcodes and the photo check, with generated test images            | Barcodes and photos from a real camera           |

## Support

This is a community project from Alamaticz. It is not a Pega product, and Pega does not support it. We read [GitHub issues](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues) but can't promise a reply time.

## Licence and credits

- **Our source code:** [Apache License 2.0](LICENSE).
- **Pega packages** that `npm install` downloads keep Pega's own licences, which limit them to use with Pega software. A built component contains some of that code.
- Based on the Camera Capture component of Pega's [Constellation UI Gallery](https://github.com/pegasystems/constellation-ui-gallery), contributed by Gurbinder Singh working with [Bits In Glass](https://www.bitsinglass.com).
- Photo metadata is read with [exifr](https://github.com/MikeKovarik/exifr) (MIT).
- Barcodes are read with [ZXing for JS](https://github.com/zxing-js/library) (Apache-2.0).
- City names come from [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). We shortened the list.

See [NOTICE](NOTICE) for details.
