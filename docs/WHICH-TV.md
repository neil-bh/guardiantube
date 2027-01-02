# Which TV do I have?

- **The TV, stick or box has the Google Play Store:** it runs Android TV or Google TV. Go to [Android TV and Google TV](#android-tv-and-google-tv).
- **It is a Samsung:** go to [Samsung](#samsung).
- **Anything else** (Fire TV, Roku, LG, Apple TV): there is no GuardianTube for it yet.

## Samsung

There are two GuardianTube files for Samsung TVs. The right one depends on the year your TV **model** came out, not
the year you bought it.

| TV from | Year letter | File to install | Model code looks like |
|---|---|---|---|
| 2021 to 2026 | A, B, C, D, F or H | [`GuardianTube.wgt`](https://github.com/neil-bh/guardiantube/releases/latest/download/GuardianTube.wgt) | Q60**A**, QN85**B**, **C**U7100, S90**D**, U8000**F** |
| 2017 to 2020 | M, N, R or T | [`GuardianTube-Old-Experimental.wgt`](https://github.com/neil-bh/guardiantube/releases/latest/download/GuardianTube-Old-Experimental.wgt) (**Experimental**) | **M**U6400, **N**U7100, Q60**R**, **T**U7100 |
| 2016 or earlier | K, J, H or F | Neither: GuardianTube does not run on it | **K**S7000, **J**U6400, **H**U7500 |

### Find the year letter

1. **Find the model code.** On the TV, open Settings, then Support, then About This TV. It is also on the label on the
   back. It looks like `QE50Q60CAUXXU`. Samsung has
   [more help finding it](https://www.samsung.com/uk/support/how-to-find-the-model-and-serial-number/).
2. **Skip the start.** Ignore the first two letters and the screen size after them. `QE50Q60CAUXXU` leaves `Q60CAUXXU`.
3. **Find the year letter.** Look at the first number in what is left:
   - **Two or three digits** (`Q60C`, `QN85B`, `S90D`): the letter straight after the number. Q60**C** is a 2023 TV.
   - **Four digits** (`CU7100`, `TU7100`, `M5500`): the very first letter. **T**U7100 is a 2020 TV. If it starts with U,
     as in U8000**F**, use the letter after the number.

### Every year

| Letter | Year | Tizen version when new |
|---|---|---|
| M | 2017 | 3.0 |
| N | 2018 | 4.0 |
| R | 2019 | 5.0 |
| T | 2020 | 5.5 |
| A | 2021 | 6.0 |
| B | 2022 | 6.5 |
| C | 2023 | 7.0 |
| D | 2024 | 8.0 |
| F | 2025 | 9.0 |
| H | 2026 | 10.0 |

Go by the model year and not the Tizen version the TV shows now: updates can raise the version on a newer TV.

### Exceptions

- **Early QLED TVs.** Q7F, Q8C and Q9F are from 2017, and codes with FN, such as Q7FN, are from 2018. They need the file
  for 2017 to 2020. A 2025 TV is also called Q7F, so search for the year of that one.
- **The first Frame.** LS003 is from 2017 and needs the file for 2017 to 2020.
- **Four-digit codes that start with F or H,** such as H5000. Those letters were also used in 2013 and 2014, so search
  for the year.

The years come from [Samsung's own list of TV models](https://developer.samsung.com/smarttv/develop/specifications/tv-model-groups.html).

## Android TV and Google TV

**This version is experimental: it has not been tried on a real TV yet.** It is for TVs from makers such as Sony, TCL, Philips and Hisense, and for
sticks and boxes such as Chromecast with Google TV, when they run Android TV or Google TV.

- **How to tell:** the TV has the Google Play Store. In Settings, open System or Device Preferences, then About, and find the Android TV OS version. It must be 7 or later.
- **Which file:** try [`GuardianTube-AndroidTV-Experimental.apk`](https://github.com/neil-bh/guardiantube/releases/latest/download/GuardianTube-AndroidTV-Experimental.apk) first. If the TV says the app is not
  compatible or not installed, use [`GuardianTube-AndroidTV-64bit-Experimental.apk`](https://github.com/neil-bh/guardiantube/releases/latest/download/GuardianTube-AndroidTV-64bit-Experimental.apk).
- **Not for:** a Chromecast with no remote of its own (it cannot install apps), phones and tablets, or TVs with another system such as
  Roku, LG webOS or Hisense VIDAA. Fire TV is based on Android, but has not been tried even in a simulator.

## Still not sure?

Search for your full model code and the word "year", or ask in
[Discussions](https://github.com/neil-bh/guardiantube/discussions).

Tried GuardianTube on your TV? [Tell us how it went](https://github.com/neil-bh/guardiantube/issues/new?template=device_support.yml),
good or bad. The versions for 2017 to 2020 Samsung TVs and for Android TV are experimental: they have not been tried on a real TV yet, so testers are very welcome.
