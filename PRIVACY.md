# Privacy

This tool is designed to run locally.

- Uploaded images are sent from the browser to the Flask backend running on `127.0.0.1`.
- OCR and point detection run on the local machine.
- Generated JSON files are downloaded by the browser and are not uploaded by the application.
- PaddleOCR models may be downloaded by PaddleOCR on first use and cached on the local machine.

Before publishing examples or screenshots, check that they do not contain private station data, internal service URLs, credentials, or local filesystem paths.
