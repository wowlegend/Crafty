// The two noises everything is textured with, over millions of points: smooth gradient noise and cell noise. `px` and `pz`
// make x and z come round again after that many cells, for a picture that tiles; 0 leaves them endless.
#include <math.h>
#include <stdint.h>
static inline uint32_t mix(int32_t x, int32_t y, int32_t z, uint32_t s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + (uint32_t)z * 2147483647u + s * 974634777u;
  h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 15)) * 2246822519u; return h ^ (h >> 16);
}
static inline int wrap(int i, int p) { if (!p) return i; int m = i % p; return m < 0 ? m + p : m; }
static inline float grad(uint32_t h, float x, float y, float z) {
  switch (h % 12) {
    case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
    case 4: return x + z; case 5: return -x + z; case 6: return x - z; case 7: return -x - z;
    case 8: return y + z; case 9: return -y + z; case 10: return y - z; default: return -y - z;
  }
}
static inline float fade(float t) { return t * t * t * (t * (t * 6 - 15) + 10); }
static float perlin(float x, float y, float z, int px, int pz, uint32_t s) {
  int i = (int)floorf(x), j = (int)floorf(y), k = (int)floorf(z);
  float fx = x - i, fy = y - j, fz = z - k, u = fade(fx), v = fade(fy), w = fade(fz), r[8];
  for (int c = 0; c < 8; c++) {
    int a = c & 1, b = c >> 1 & 1, d = c >> 2;
    r[c] = grad(mix(wrap(i + a, px), j + b, wrap(k + d, pz), s), fx - a, fy - b, fz - d);
  }
#define L(p, q, t) ((p) + ((q) - (p)) * (t))
  return L(L(L(r[0], r[1], u), L(r[2], r[3], u), v), L(L(r[4], r[5], u), L(r[6], r[7], u), v), w);
}
void fbm(const float *P, long n, float sx, float sy, float sz, int oct, float gain, int px, int pz, uint32_t seed, float *out) {
#pragma omp parallel for num_threads(3) schedule(static)
  for (long i = 0; i < n; i++) {
    float x = P[i * 3] / sx, y = P[i * 3 + 1] / sy, z = P[i * 3 + 2] / sz, a = 1, sum = 0, tot = 0; int qx = px, qz = pz;
    for (int o = 0; o < oct; o++) {
      sum += a * perlin(x, y, z, qx, qz, seed + o * 17); tot += a; a *= gain; x *= 2; y *= 2; z *= 2; qx *= 2; qz *= 2;
    }
    out[i] = sum / tot;
  }
}
// out: nearest distance, second nearest, and the nearest cell's own random number, distances in cells.
void cells(const float *P, long n, float sx, float sy, float sz, float jitter, int px, int pz, uint32_t seed, float *out) {
#pragma omp parallel for num_threads(3) schedule(static)
  for (long i = 0; i < n; i++) {
    float x = P[i * 3] / sx, y = P[i * 3 + 1] / sy, z = P[i * 3 + 2] / sz, f1 = 9, f2 = 9, id = 0;
    int ci = (int)floorf(x), cj = (int)floorf(y), ck = (int)floorf(z);
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
      int I = ci + a, J = cj + b, K = ck + c;
      uint32_t h = mix(wrap(I, px), J, wrap(K, pz), seed), h2 = h * 1597334677u, h3 = h * 3812015801u; h2 ^= h2 >> 15; h3 ^= h3 >> 15;
      float dx = I + 0.5f + jitter * ((h & 0xffff) / 65535.f - 0.5f) - x, dy = J + 0.5f + jitter * ((h2 & 0xffff) / 65535.f - 0.5f) - y, dz = K + 0.5f + jitter * ((h3 & 0xffff) / 65535.f - 0.5f) - z;
      float d = sqrtf(dx * dx + dy * dy + dz * dz);
      if (d < f1) { f2 = f1; f1 = d; id = (h >> 16) / 65535.f; } else if (d < f2) f2 = d;
    }
    out[i * 3] = f1; out[i * 3 + 1] = f2; out[i * 3 + 2] = id;
  }
}
// The same cells, telling where in its own cell each point is: distances, three random numbers, and the way to the cell's heart.
void shards(const float *P, long n, float sx, float sy, float sz, float jitter, int px, int pz, uint32_t seed, float *out) {
#pragma omp parallel for num_threads(3) schedule(static)
  for (long i = 0; i < n; i++) {
    float x = P[i * 3] / sx, y = P[i * 3 + 1] / sy, z = P[i * 3 + 2] / sz, *o = out + i * 7; o[0] = o[1] = 9;
    int ci = (int)floorf(x), cj = (int)floorf(y), ck = (int)floorf(z);
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
      int I = ci + a, J = cj + b, K = ck + c;
      uint32_t h = mix(wrap(I, px), J, wrap(K, pz), seed), h2 = h * 1597334677u, h3 = h * 3812015801u; h2 ^= h2 >> 15; h3 ^= h3 >> 15;
      float dx = I + 0.5f + jitter * ((h & 0xffff) / 65535.f - 0.5f) - x, dy = J + 0.5f + jitter * ((h2 & 0xffff) / 65535.f - 0.5f) - y, dz = K + 0.5f + jitter * ((h3 & 0xffff) / 65535.f - 0.5f) - z;
      float d = sqrtf(dx * dx + dy * dy + dz * dz);
      if (d < o[0]) { o[1] = o[0]; o[0] = d; o[2] = (h >> 16) / 65535.f; o[3] = (h2 >> 16) / 65535.f; o[4] = (h3 >> 16) / 65535.f; o[5] = -dx; o[6] = -dy; } else if (d < o[1]) o[1] = d;
    }
  }
}
