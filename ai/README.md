# AI service

Checks photos, compares descriptions and writes out voice messages for the backend. It runs on SMKC's own machine without the internet, keeps no photos or recordings and writes no personal data to its log. People decide; the answers are only hints for them.

| Endpoint                           | Takes               | Answers                                                                  |
| ---------------------------------- | ------------------- | ------------------------------------------------------------------------ |
| `/validate-photo`                  | a JPEG              | `verdict` (`VALID`, `INVALID`, `UNCERTAIN`), `reason` and `confidence`   |
| `/risk`                            | a JPEG              | `risk` from 0 to 1, `level`, and the number and size of the potholes     |
| `/fingerprint`                     | a JPEG              | 16 hexadecimal digits that are nearly the same for nearly the same photo |
| `/text-similarity`                 | `text` and `others` | a number from 0 to 1 for each of the others                              |
| `/speech-to-text/mr`, `/hi`, `/en` | a WAV file          | `text`, which is `null` when nothing was understood, and `confidence`    |
| `/health`                          | nothing             | `ok`                                                                     |

The first model decides whether the photo shows a road. Only a confident "not a road" gives `INVALID`. Then the second model looks for potholes. One found with enough confidence gives `VALID`. Everything else is `UNCERTAIN`, and a dark photo is never `INVALID`. The risk is a rule in `app/risk.py`, not a model. How close the photo was taken changes the size, so it is rough.

## Run it on Windows

You need 64-bit Python 3.12 or newer, and about 2 GB of free disk space. In `ai/`:

```powershell
py -3 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python download_models.py
Copy-Item .env.example .env
notepad .env
```

`download_models.py` needs the internet once, loads 638 MB for the photos and texts and 570 MB for the speech, and checks every file against the checksum in `models.json`. If the connection is lost, run it again and it continues where it stopped. With `--without-speech` it leaves the speech models out. Set `AI_SPEECH=0` then. For `AI_KEY`, paste the output of this command, and put the same value in `backend/.env` with `AI_URL=http://127.0.0.1:8001`:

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

## Keep our own copy of the models

The model files come from pages of other people, who can change or delete them. Copy the folder `models` to a place that SMKC backs up, next to `models.json` with the checksums:

```powershell
Copy-Item -Recurse models, models.json D:\sadaksetu-models
```

To use the copy, put the files back into `ai\models`. `download_models.py` then only checks them and loads nothing.

## On another machine than the backend

ONNX Runtime has not been tried on Windows Server 2016. If it does not run there, use another machine of SMKC: set `AI_HOST` to the address of that machine, `AI_ALLOWED_CLIENTS` to the address of the backend, and `AI_URL` in `backend/.env`. Let the firewall open the port only for the backend.

The service itself speaks plain HTTP. Between two machines, the photos and the key can then be read on the network, so put a reverse proxy with HTTPS in front of it.

## Models

| Part           | Model and exact version                                                                                                                                         | Licence    | Trained on                                                                                                                                                  |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Road or not    | SigLIP 2 base patch16-224, `onnx-community/siglip2-base-patch16-224-ONNX` at `dedd1e35`                                                                         | Apache-2.0 | WebLI, pictures and texts from the web that Google collected. Not public, so its terms cannot be checked.                                                   |
| Potholes       | RF-DETR Nano, `JBWan94/afroviewz-pothole-detector` at `5e6aaaaf`                                                                                                | Apache-2.0 | Stellenbosch Road Pothole Images (CC0 1.0), and two Roboflow sets, `pothole-detection-6vpbs` and `potholes-detection-jbnou` (CC BY 4.0, so name the source) |
| Descriptions   | LaBSE, `Xenova/LaBSE` at `147002d5`, with the tokenizer and last layer of `sentence-transformers/LaBSE` at `836121a0`                                           | Apache-2.0 | Web pages and translated sentences in 109 languages, with Marathi, Hindi and English. Not public.                                                           |
| Marathi speech | IndicConformer large, `ai4bharat/indicconformer_stt_mr_hybrid_ctc_rnnt_large`, converted in `parismitaglobalsolutions/indicconformer-sherpa-onnx` at `9721eb71` | MIT        | Recordings that AI4Bharat of IIT Madras collected. SMKC to confirm.                                                                                         |
| Hindi speech   | The same for Hindi, `ai4bharat/indicconformer_stt_hi_hybrid_ctc_rnnt_large`                                                                                     | MIT        | As above. SMKC to confirm.                                                                                                                                  |
| English speech | FastConformer CTC by NVIDIA, `sherpa-onnx-nemo-fast-conformer-ctc-en-24500`, from the same page                                                                 | CC BY 4.0  | About 8500 hours of English that NVIDIA lists, such as LibriSpeech, Fisher and Common Voice. SMKC to confirm.                                               |
| Fingerprint    | No model. A perceptual hash in `app/fingerprint.py`.                                                                                                            |            |                                                                                                                                                             |

The licences and training data are what the model pages say. None of these is AGPL or limited to non-commercial use. The speech files are smaller versions that someone else converted, so SMKC should confirm them too. The full versions and checksums are in `models.json`. No `.pth` file is used: the models are `.onnx` and `.safetensors` files, which hold no Python code.

The English speech model is "FastConformer CTC" by NVIDIA, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), and was converted to ONNX and made smaller. This credit has to stay with the model.

Not used:

- Ultralytics YOLO, because it is AGPL-3.0.
- RF-DETR Small trained on RDD2022 (`dronefreak/rdd2022-rfdetr-small`). It found 4 of 172 potholes in our sample, 1 of 35 in the photos from India.
- Whisper small for speech. It was more than ten times slower for English and not better, and could not finish Marathi and Hindi in the time of the test.
- The IndicConformer model for 22 languages. It needs twice the memory and made more errors in Marathi and Hindi. None of these models knows English.
- PyAV and FFmpeg for sound files, because their licence is not clear. The app records WAV, which needs neither.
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

Speech, measured with `evaluate_speech.py` on 46 recordings per language from the public FLEURS set:

| Language | Wrong words | Wrong letters |
| -------- | ----------- | ------------- |
| Marathi  | 17%         | 5%            |
| Hindi    | 10%         | 4%            |
| English  | 6%          | 3%            |

With other voices in the background, 10 dB quieter, about 26%, 18% and 13% of the words were wrong. Many errors in Marathi are only another spelling. These people read whole sentences aloud, so expect more errors beside a road. Recordings from Sangli were not measured.

A text counts as not understood below `AI_SPEECH_FROM`. Right languages were above 0.8, and English said to the Marathi model stayed below 0.8. Kannada said to the Marathi model often passes, so the citizen has to read the text.

A minute of Marathi takes about 7 seconds on two processor threads. The speech models need about 0.7 GB of memory, and 0.8 GB more while they write out a whole minute.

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

## Measure the speech on our own recordings

Put the recordings in these folders. Each one is a WAV file with one channel and 16 bits, and a `.txt` file of the same name has the right words:

```
recordings/mr
recordings/hi
recordings/en
```

```powershell
.venv\Scripts\python evaluate_speech.py recordings
```

It prints the share of wrong words and letters for each language. Git ignores `recordings`. Voices are personal data, so ask the people first and delete the files afterwards.
