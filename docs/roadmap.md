# Roadmap

Nothing here is built yet. It's what Pawlaroid is heading toward, roughly in order.

## Uploads

The main feature: the iOS and iPadOS app uploads photos to the server. Every upload is auditable, so you can see which device uploaded a photo, and when. Where uploads are saved, and what they're named, is set in the [upload settings](#upload-settings).

Optional:

* Metadata files -- A metadata file saved next to each original
* Checksums -- A checksum kept for each file, with an error reported when one no longer matches

## Application settings

Apart from the launch settings in `settings.json`, the server's settings are set in the web UI and kept in the database.

### Upload settings

#### Path

The path a photo is saved to, including its filename. A path mixes text and variables, such as the capture date (with options for its day, month and year), the upload date, the device that uploaded it and the media type. The settings page sets it by dragging and dropping variables.

A path can include optional parts, such as a suffix for a duplicate that adds `-(2)` to the second file without putting `-(1)` on the first.

#### Other upload settings

* External metadata
  * Saved in a file next to the media file, like `{filename}.ext`
* Duplicate check
  * Filename only
  * Metadata
  * Checksum (default)
  * Bytes on disk
* Duplicate behavior
  * Overwrite (default)
  * Keep both, which needs the path's duplicate part, or it works like Overwrite
  * Keep the most recent, by capture time

### Server settings

Still to be worked out, and likely to cover jobs and background tasks.

## Jobs

A job queue that runs jobs on a schedule or on uploads. Uploaded photos can start a job for each photo, or a batched job that waits a set debounce time. Jobs can be:

* Scripts in a `scripts/` folder in the config folder
* JavaScript scripts
* Built-in integrations
  * Immich
  * PhotoPrism
* Server checks, which compare the database against the disk

## Backups

Archived backups of the Pawlaroid database, made automatically. They leave out short-lived data such as sessions.

## Encryption

Files stored encrypted with AES, with a key you upload.

## Offsite backups

Direct integrations with S3, B2 and similar services.
