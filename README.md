# Camera Capture for Pega Constellation

A form field for Pega Constellation. The user takes a photo or uploads an image, crops it, adds text, and saves it to the case as an attachment. The field also saves the image details, such as the date, location and nearest city.

> **Preview, version 0.9.0.** The component has been tested in a browser with a simulated Pega. **It has not been tested inside a real Pega system yet.** Try it in a development environment first, and please [report what you find](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues).

![An image ready to save, with its type, size, date, location and nearest place](docs/images/review.png)

## Choose the right branch

Each Pega version needs its own branch. **This branch is for Pega 24.2.**

| Pega Infinity | Branch         | Node.js                |
| ------------- | -------------- | ---------------------- |
| 25.1.x        | `release/25.1` | 24.4.1 or later (24.x) |
| 24.2          | `release/24.2` | 18 or 20               |
| 24.1          | `release/24.1` | 18 or 20               |

Pega '26 is not supported yet.

## What it does

- **Camera or upload.** Uses the rear or front camera, or accepts a JPEG, PNG, WebP or HEIC file.
- **Crop and text.** Works with a mouse, touch or keyboard. The text becomes part of the saved image.
- **Compression.** Makes a large image smaller to fit your limit, and says so if it can't.
- **Metadata.** Saves details to separate case properties, to one JSON property, or to both.
- **Place name.** Turns coordinates into the nearest city, such as `Chennai, India`. This happens inside the browser, so the location is not sent to a map service.
- **Accessible.** Labels, keyboard control and status messages for screen readers.

| Crop                                       | Add text                                         |
| ------------------------------------------ | ------------------------------------------------ |
| ![Cropping an image](docs/images/crop.png) | ![Adding text to an image](docs/images/text.png) |

## Try it without Pega

```shell
git clone --branch release/24.2 https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components.git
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

| Setting                        | Default | Notes                                                              |
| ------------------------------ | ------- | ------------------------------------------------------------------ |
| Allow camera, Allow upload     | On      |                                                                    |
| Preferred camera               | Rear    |                                                                    |
| Maximum file size (KB)         | 2048    | The Pega limit is used if it is lower                              |
| Compress images over the limit | On      | Keeps the long side at 1000 pixels or more, so text stays readable |
| Allow crop, Allow text         | On      | Consider turning both off for identity documents                   |
| Capture location               | **Off** | Personal data. Also controls the place name                        |
| Attachment category            | `File`  |                                                                    |

### Metadata

| Value                                                               | Property type                      |
| ------------------------------------------------------------------- | ---------------------------------- |
| Source, file type, text on the image, location source, device model | Text                               |
| Nearest place, attachment ID                                        | Text                               |
| Original size, saved size (KB), latitude, longitude                 | Decimal                            |
| Width, height                                                       | Integer                            |
| Edited                                                              | True/False                         |
| Taken on                                                            | Date & time                        |
| All metadata as JSON                                                | Text, with no short maximum length |

Set up the **attachment ID** property if users may replace or remove an image. Without it, the old image stays on the case.

## Privacy and limits

- **A photo can contain a hidden location.** An image that is not edited or compressed is saved exactly as it is, including any GPS data inside the file, **even when Capture location is off**. Edited and compressed images lose that data.
- **Metadata is not proof.** Anyone can change the data in a photo or the clock of a device.
- **Location is often missing.** The user can refuse it, and many phones and apps remove it from photos.
- **The place name is approximate.** It names the nearest city in a list of about 11,700, not a street or village. In a check against known towns, the country was right for 94.6% worldwide, wrong for 1.9% and blank for the rest.
- **Date taken** assumes the user's own time zone when the photo doesn't record one. The JSON keeps the original time.
- An image is attached as soon as the user selects **Use this image**. If they then leave without submitting, it stays on the case.
- Your site must allow the camera. A `Permissions-Policy` header, or a page that embeds Pega, can block it.

## What has been tested

| Tested                                                             | Not tested yet                                   |
| ------------------------------------------------------------------ | ------------------------------------------------ |
| Automated tests, code checks and a build with Pega's own builder   | Publishing to Pega and choosing it in App Studio |
| Upload, crop, text, compression and metadata in a Chromium browser | Saving to a real case, and required-field checks |
| Camera, with a simulated video stream                              | A physical camera, phones, Safari and Firefox    |
| Automated accessibility scan, and a 320 pixel wide screen          | Screen readers                                   |
| JPEG and PNG                                                       | HEIC and WebP files                              |

## Support

This is a community project from Alamaticz. It is not a Pega product, and Pega does not support it. We read [GitHub issues](https://github.com/Alamaticz-Solutions/Alamaticz-Custom-Components/issues) but can't promise a reply time.

## Licence and credits

- **Our source code:** [Apache License 2.0](LICENSE).
- **Pega packages** that `npm install` downloads keep Pega's own licences, which limit them to use with Pega software. A built component contains some of that code.
- Based on the Camera Capture component of Pega's [Constellation UI Gallery](https://github.com/pegasystems/constellation-ui-gallery), contributed by Gurbinder Singh working with [Bits In Glass](https://www.bitsinglass.com).
- Photo metadata is read with [exifr](https://github.com/MikeKovarik/exifr) (MIT).
- City names come from [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). We shortened the list.

See [NOTICE](NOTICE) for details.
