# Changelog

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
