# Third-party software and data

No source code was copied from KeepTrack, tar1090 or satvis. The dome, WGS84 fallback and UI are original implementations.

- [Skyfield](https://rhodesmill.org/skyfield/earth-satellites.html) and [sgp4](https://github.com/brandon-rhodes/python-sgp4) use the MIT license. The dated ISS TLE, Bluffton observer and expected angles in the reference test come from Skyfield's Earth Satellites example.
- [CelesTrak GP](https://celestrak.org/NORAD/documentation/gp-data-formats.php) supplies public orbital elements. Queries request GPS operational spacecraft and NORAD 25544. No elements are committed.
- [CesiumJS](https://github.com/CesiumGS/cesium/tree/1.130) is Apache-2.0. The asset preparation step copies the prebuilt distribution including third-party credits from the npm package. Keep the viewer attribution visible. [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) raster imagery is public domain. No Cesium ion key, remote basemap or MapLibre tiles are requested.
- [Playwright](https://github.com/microsoft/playwright) is Apache-2.0 and used only for testing. Existing dependencies and research are listed in RESEARCH.md.
