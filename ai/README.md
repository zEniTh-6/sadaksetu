# AI service

Checks photos and compares descriptions for the backend worker. It runs on SMKC's own machine without the internet, keeps no photos and writes no personal data to its log. People decide; the answers are only hints for them.

| Endpoint           | Takes               | Answers                                                                  |
| ------------------ | ------------------- | ------------------------------------------------------------------------ |
| `/validate-photo`  | a JPEG              | `verdict` (`VALID`, `INVALID`, `UNCERTAIN`), `reason` and `confidence`   |
| `/risk`            | a JPEG              | `risk` from 0 to 1, `level`, and the number and size of the potholes     |
| `/fingerprint`     | a JPEG              | 16 hexadecimal digits that are nearly the same for nearly the same photo |
| `/text-similarity` | `text` and `others` | a number from 0 to 1 for each of the others                              |
| `/health`          | nothing             | `ok`                                                                     |

The first model decides whether the photo shows a road. Only a confident "not a road" gives `INVALID`. Then the second model looks for potholes. One found with enough confidence gives `VALID`. Everything else is `UNCERTAIN`, and a dark photo is never `INVALID`. The risk is a rule in `app/risk.py`, not a model. How close the photo was taken changes the size, so it is rough.

## Run it on Windows

You need 64-bit Python 3.12 or newer, and about 1.5 GB of free disk space. In `ai/`:

```powershell
py -3 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python download_models.py
Copy-Item .env.example .env
notepad .env
```

`download_models.py` needs the internet once, loads 608 MB and checks every file against the checksum in `models.json`. If the connection is lost, run it again and it continues where it stopped. For `AI_KEY`, paste the output of this command, and put the same value in `backend/.env` with `AI_URL=http://127.0.0.1:8001`:

```powershell
.venv\Scripts\python -c "import secrets; print(secrets.token_hex(32))"
```

Start it, and leave the window open:

```powershell
.venv\Scripts\python -m app
```

The worker retries while the service is stopped, so the two can start in any order. After the last failed try, `npm run requeue-ai-checks` in `backend/` starts the failed checks again.

## Install it without the internet

On a machine with internet, and with the same Windows and Python version:

```powershell
.venv\Scripts\python -m pip download -r requirements.txt -d packages
```

Copy the `ai` folder without `.venv`, and with `models` and `packages`, to SMKC's machine. There, create `.venv` as above and install with:

```powershell
.venv\Scripts\python -m pip install --no-index --find-links packages -r requirements.txt
```

The service checks the checksums again when it starts.

## On another machine than the backend

ONNX Runtime has not been tried on Windows Server 2016. If it does not run there, use another machine of SMKC: set `AI_HOST` to the address of that machine, `AI_ALLOWED_CLIENTS` to the address of the backend, and `AI_URL` in `backend/.env`. Let the firewall open the port only for the backend.

The service itself speaks plain HTTP. Between two machines, the photos and the key can then be read on the network, so put a reverse proxy with HTTPS in front of it.

## Models

| Part         | Model and exact version                                                                                               | Licence    | Trained on                                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Road or not  | SigLIP 2 base patch16-224, `onnx-community/siglip2-base-patch16-224-ONNX` at `dedd1e35`                               | Apache-2.0 | WebLI, pictures and texts from the web that Google collected. Not public, so its terms cannot be checked.                                                   |
| Potholes     | RF-DETR Nano, `JBWan94/afroviewz-pothole-detector` at `5e6aaaaf`                                                      | Apache-2.0 | Stellenbosch Road Pothole Images (CC0 1.0), and two Roboflow sets, `pothole-detection-6vpbs` and `potholes-detection-jbnou` (CC BY 4.0, so name the source) |
| Descriptions | LaBSE, `Xenova/LaBSE` at `147002d5`, with the tokenizer and last layer of `sentence-transformers/LaBSE` at `836121a0` | Apache-2.0 | Web pages and translated sentences in 109 languages, with Marathi, Hindi and English. Not public.                                                           |
| Fingerprint  | No model. A perceptual hash in `app/fingerprint.py`.                                                                  |            |                                                                                                                                                             |

The licences and training data are what the model pages say. None of these is AGPL or limited to non-commercial use. The full versions and checksums are in `models.json`. No `.pth` file is used: the models are `.onnx` and `.safetensors` files, which hold no Python code.

Not used:

- Ultralytics YOLO, because it is AGPL-3.0.
- RF-DETR Small trained on RDD2022 (`dronefreak/rdd2022-rfdetr-small`). It found 4 of 172 potholes in our sample, 1 of 35 in the photos from India.
- Multilingual MiniLM for the descriptions, because a part of its training data is thought to be for non-commercial research only.

`road-prompts.safetensors` holds the descriptions of a road, a person, a screen and so on in the form that the first model compares with. To change them, edit `make_road_prompts.py` and run `download_models.py --for-prompts` and then `make_road_prompts.py`.

## How good it is

Measured with `evaluate.py` and the settings in `.env.example`:

| Folder              | Photos | Right | Notes                              |
| ------------------- | ------ | ----- | ---------------------------------- |
| `pothole`           | 93     | 48%   | 45 `VALID`, the others `UNCERTAIN` |
| `normal_road`       | 60     | 97%   | 58 `UNCERTAIN`, 2 `VALID`          |
| `not_a_road`        | 19     | 95%   | 18 `INVALID`, 1 `UNCERTAIN`        |
| `wet_or_night_road` | 0      |       | not measured                       |

The road photos are a sample from the test part of RDD2022, taken from vehicles in several countries. The 19 others are screenshots of our own app. No road photo was called `INVALID`. Selfies, rooms, close-up phone photos and roads in Sangli were not measured, and the pothole model was trained on dry roads in daylight. So about half of the real potholes end with "Photo check unsure", and the Officer looks at them as before.

The text model gave 0.68 to 0.88 for descriptions with the same meaning in Marathi, Hindi and English, and 0.28 to 0.42 for different ones, in a few examples of our own. It does not understand Marathi written in English letters (0.21 to 0.29 for the same meaning), so the backend does not compare those.

## Measure it on photos from Sangli

Put `.jpg` files in these four folders:

```
photos/test/pothole
photos/test/normal_road
photos/test/wet_or_night_road
photos/test/not_a_road
```

```powershell
.venv\Scripts\python evaluate.py photos\test
```

For a wet or dark road, `VALID` and `UNCERTAIN` both count as right. `--not-road-from` and `--pothole-from` try other limits. `photos/` is ignored by git, because the photos can show people.

Keep the test photos apart from photos used for fine-tuning. With `--training photos\training`, the script stops if a test photo is also in that folder, even in another size.

## Speed

Measured with `measure.py` on Linux with 4 processor threads, median per photo:

| Threads | Road check | Pothole check | One description | Most memory | Start |
| ------- | ---------- | ------------- | --------------- | ----------- | ----- |
| 4       | 124 ms     | 135 ms        | 13 ms           | 1218 MB     | 2.4 s |
| 2       | 159 ms     | 180 ms        | 16 ms           | 1221 MB     |       |

Windows was not measured. Run this on the real machine:

```powershell
.venv\Scripts\python measure.py photos\test
```

If it is much slower, raise `AI_TIMEOUT_SECONDS` in `backend/.env`.

## Test

The tests need no model files.

```powershell
.venv\Scripts\python -m pip install -r requirements-dev.txt
.venv\Scripts\python -m pytest
.venv\Scripts\python -m ruff check .
```
