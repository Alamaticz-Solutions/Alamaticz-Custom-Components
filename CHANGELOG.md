# Changelog

## 0.11.0 (preview)

Not tested inside a real Pega system yet.

### Added

- When an image is over the limit, the user sees its size and the limit, and is asked to compress it. Turn off **Ask before compressing** to compress without asking.

### Changed

- **Ask before compressing** is on by default. Earlier versions compressed without asking.
- A compressed image stays as close to the limit as quality allows, instead of ending far below it
- With a high limit, a large photo keeps up to 100 megapixels on a computer. It was 16 before, and still is on phones.

## 0.10.0 (preview)

Not tested inside a real Pega system yet.

### Added

- Rotate and flip
- Hide details: black out or blur parts of the image for good
- Draw arrows, boxes and circles
- Switch between cameras while taking a photo
- A warning when an image looks blurry or dark. The user can still save it.
- Read a QR code or barcode and save its value and type. Off by default.
- Appearance settings: button colors, shape and position, font, text size and color, border, corners and background
- Your own text for 14 buttons and labels

### Changed

- The JSON layout is now `schemaVersion` 2, with `code` and `quality` added. Nothing was removed or renamed.
- Rotate, hide details, draw, camera switching and the quality warning are **on** by default. Turn off what you don't need, especially for identity documents.
- The built component is larger, because it contains a barcode reader

### Fixed

- Buttons are no longer indented when they wrap to a new line

## 0.9.0 (preview)

First public version, for Pega '25 (25.1.x). Not tested inside a real Pega system yet.

### Added

- Form field that takes a photo or uploads an image, and saves it as a case attachment
- Crop and text, with undo and reset
- Compression to a size limit that you set
- Metadata in separate properties and in one JSON property
- Nearest city and country, found without sending the location anywhere
- Replace and remove, and a retry when saving fails
- Settings to turn off the camera, upload, crop, text and location

### Changed from the original Pega gallery component

- It is a form field instead of a case widget
- It asks for the rear camera, saves JPEG instead of PNG, and keeps messages on screen
- All text can be translated
