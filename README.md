# Look sheet: 72cc1d6

41 frames in frames/ (800 px JPEG; full PNGs in the run's look-frames artifact). Renderer: ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version).

## Look judge: PASS

Renderer: ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version). Storybook median 0.9675, main main 0.966, median change -0.001.

| frame | storybook | delta | L | contrast | chroma | noise | flags |
|---|---|---|---|---|---|---|---|
| hearth-0.30.png | 0.987 | -0.007 | 0.4253 | 0.1506 | 0.071 | 0.0069 | too dark |
| hearth-0.48.png | 0.879 | -0.003 | 0.4346 | 0.131 | 0.0909 | 0.007 | too dark |
| hearth-0.55.png | 0.899 | -0.03 | 0.3189 | 0.1023 | 0.0564 | 0.0054 |  |
| hearth-0.75.png | 0.871 | -0.067 | 0.3141 | 0.0988 | 0.055 | 0.0051 |  |
| forest-edge-0.30.png | 0.311 | -0.146 | 0.4669 | 0.2311 | 0.0771 | 0.005 |  |
| forest-edge-0.48.png | 0.757 |  | 0.5816 | 0.1955 | 0.0863 | 0.004 |  |
| forest-edge-0.55.png | 0.201 | 0.018 | 0.3191 | 0.114 | 0.079 | 0.0037 |  |
| forest-edge-0.75.png | 0.286 | 0.007 | 0.2808 | 0.0941 | 0.0713 | 0.0036 |  |
| coast-0.30.png | 0.929 |  | 0.6489 | 0.2123 | 0.0566 | 0.0045 |  |
| coast-0.48.png | 0.969 | 0.007 | 0.6216 | 0.16 | 0.0968 | 0.0042 |  |
| coast-0.55.png | 0.974 | -0.001 | 0.4646 | 0.1276 | 0.0522 | 0.0037 |  |
| coast-0.75.png | 0.968 | 0.072 | 0.3952 | 0.0825 | 0.0571 | 0.0035 |  |
| snow-terrace-0.30.png | 0.901 | 0.006 | 0.5214 | 0.2399 | 0.0372 | 0.0059 |  |
| snow-terrace-0.48.png | 0.613 | 0.095 | 0.5418 | 0.2124 | 0.0623 | 0.0058 |  |
| snow-terrace-0.55.png | 0.745 |  | 0.3946 | 0.159 | 0.0442 | 0.0043 |  |
| snow-terrace-0.75.png | 0.924 | 0.592 | 0.3396 | 0.1179 | 0.0457 | 0.0041 |  |
| eye-000-0.30.png | 0.916 | -0.012 | 0.5557 | 0.1973 | 0.0602 | 0.0033 |  |
| eye-120-0.30.png | 0.995 | 0.002 | 0.4713 | 0.2181 | 0.0739 | 0.0041 |  |
| eye-240-0.30.png | 0.985 | 0.009 | 0.566 | 0.2129 | 0.0701 | 0.0037 |  |
| eye-000-0.48.png | 0.979 | -0.009 | 0.5818 | 0.2094 | 0.0713 | 0.0029 |  |
| eye-120-0.48.png | 0.983 | 0.007 | 0.4525 | 0.2058 | 0.0726 | 0.0054 |  |
| eye-240-0.48.png | 0.967 | -0.012 | 0.5362 | 0.2323 | 0.0506 | 0.005 |  |
| eye-000-0.55.png | 0.989 | -0.001 | 0.3653 | 0.1521 | 0.0494 | 0.0029 |  |
| eye-120-0.55.png | 0.991 | -0.002 | 0.3484 | 0.1469 | 0.0572 | 0.0035 |  |
| eye-240-0.55.png | 0.997 | -0.001 | 0.3822 | 0.1428 | 0.0556 | 0.0032 |  |
| eye-000-0.75.png | 0.979 | -0.001 | 0.3452 | 0.149 | 0.0445 | 0.003 |  |
| eye-120-0.75.png | 0.982 | -0.01 | 0.2942 | 0.1413 | 0.0541 | 0.0031 |  |
| eye-240-0.75.png | 0.974 | 0.008 | 0.3339 | 0.1295 | 0.054 | 0.0032 |  |

## WebGPU arm

41 frames in frames-webgpu/ (800 px JPEG; full PNGs in the run's look-frames artifact). Renderer: WebGPU (apple).

## Look judge: REGRESSED

Renderer: WebGPU (apple). Storybook median 0.4335, main main 0.8200000000000001, median change -0.2465.

- storybook median change -0.2465 over 28 paired frames (main 0.8200000000000001 -> 0.4335)

Read these frames:
- hearth-0.30.png: storybook 0.996 -> 0.132
- hearth-0.48.png: storybook 0.985 -> 0.09
- hearth-0.55.png: storybook 0.973 -> 0.201
- hearth-0.75.png: storybook 0.951 -> 0.132
- forest-edge-0.48.png: storybook 0.607 -> 0.054
- coast-0.48.png: storybook 0.862 -> 0.507
- coast-0.55.png: storybook 0.995 -> 0.828
- coast-0.75.png: storybook 0.857 -> 0.06
- snow-terrace-0.30.png: storybook 0.969 -> 0.147
- snow-terrace-0.55.png: storybook 0.785 -> 0.19
- eye-120-0.30.png: storybook 0.978 -> 0.824
- eye-240-0.30.png: storybook 0.914 -> 0.464
- eye-120-0.48.png: storybook 0.806 -> 0.564
- eye-240-0.48.png: storybook 0.939 -> 0.688
- eye-120-0.55.png: storybook 0.834 -> 0.274
- eye-120-0.75.png: storybook 0.862 -> 0.556

| frame | storybook | delta | L | contrast | chroma | noise | flags |
|---|---|---|---|---|---|---|---|
| hearth-0.30.png | 0.132 | -0.864 | 0.8965 | 0.1827 | 0.0178 | 0.0023 | washed out, dull |
| hearth-0.48.png | 0.09 | -0.895 | 0.8033 | 0.1624 | 0.0658 | 0.0023 |  |
| hearth-0.55.png | 0.201 | -0.772 | 0.6142 | 0.0958 | 0.0482 | 0.0016 | washed out |
| hearth-0.75.png | 0.132 | -0.819 | 0.4185 | 0.0595 | 0.0626 | 0.0014 |  |
| forest-edge-0.30.png | 0.109 | -0.103 | 0.8963 | 0.183 | 0.0178 | 0.0022 | washed out, dull |
| forest-edge-0.48.png | 0.054 | -0.553 | 0.8018 | 0.1624 | 0.0678 | 0.0023 |  |
| forest-edge-0.55.png | 0.093 | -0.019 | 0.6107 | 0.0952 | 0.0483 | 0.0015 | washed out |
| forest-edge-0.75.png | 0.122 | -0.049 | 0.4125 | 0.0656 | 0.097 | 0.0017 |  |
| coast-0.30.png | 0.881 | -0.095 | 0.7646 | 0.1931 | 0.0563 | 0.0026 |  |
| coast-0.48.png | 0.507 | -0.355 | 0.6354 | 0.1587 | 0.0896 | 0.0028 |  |
| coast-0.55.png | 0.828 | -0.167 | 0.4946 | 0.1237 | 0.0617 | 0.0021 |  |
| coast-0.75.png | 0.06 | -0.797 | 0.4376 | 0.0939 | 0.0669 | 0.0019 |  |
| snow-terrace-0.30.png | 0.147 | -0.822 | 0.8736 | 0.1774 | 0.0252 | 0.0023 | washed out, dull |
| snow-terrace-0.48.png | 0.155 | -0.387 | 0.785 | 0.1601 | 0.1019 | 0.0022 |  |
| snow-terrace-0.55.png | 0.19 | -0.595 | 0.6291 | 0.1115 | 0.077 | 0.0015 | washed out |
| snow-terrace-0.75.png | 0.671 | -0.101 | 0.4421 | 0.0999 | 0.0928 | 0.0014 |  |
| eye-000-0.30.png | 0.679 | -0.021 | 0.8763 | 0.1698 | 0.0334 | 0.002 | washed out, dull |
| eye-120-0.30.png | 0.824 | -0.154 | 0.8707 | 0.1695 | 0.0357 | 0.002 | washed out |
| eye-240-0.30.png | 0.464 | -0.45 | 0.871 | 0.1704 | 0.0352 | 0.002 | washed out |
| eye-000-0.48.png | 0.587 | -0.057 | 0.7752 | 0.1816 | 0.0974 | 0.0025 |  |
| eye-120-0.48.png | 0.564 | -0.242 | 0.7218 | 0.2036 | 0.1011 | 0.0034 |  |
| eye-240-0.48.png | 0.688 | -0.251 | 0.724 | 0.194 | 0.1078 | 0.0031 |  |
| eye-000-0.55.png | 0.818 | 0.289 | 0.6192 | 0.1405 | 0.052 | 0.0024 | washed out |
| eye-120-0.55.png | 0.274 | -0.56 | 0.6019 | 0.114 | 0.0534 | 0.0019 | washed out |
| eye-240-0.55.png | 0.541 | -0.155 | 0.5949 | 0.1094 | 0.052 | 0.0019 | washed out |
| eye-000-0.75.png | 0.886 | 0.138 | 0.4755 | 0.1234 | 0.0624 | 0.0019 |  |
| eye-120-0.75.png | 0.556 | -0.306 | 0.442 | 0.0938 | 0.065 | 0.0018 |  |
| eye-240-0.75.png | 0.403 | -0.029 | 0.4364 | 0.0867 | 0.0638 | 0.0018 |  |
