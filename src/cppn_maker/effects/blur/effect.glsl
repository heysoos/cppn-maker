//@pass
uniform float p_radius;
vec4 effect() {
    float sigma = p_radius;
    if (sigma < 1e-4) return at(vPx);
    int n = int(ceil(3.0 * sigma));
    vec4 sum = vec4(0.0);
    float wsum = 0.0;
    for (int i = -n; i <= n; i++) {
        float w = exp(-float(i * i) / (2.0 * sigma * sigma));
        sum += w * at(vPx + vec2(float(i), 0.0));
        wsum += w;
    }
    return sum / wsum;
}
//@pass
uniform float p_radius;
vec4 effect() {
    float sigma = p_radius;
    if (sigma < 1e-4) return at(vPx);
    int n = int(ceil(3.0 * sigma));
    vec4 sum = vec4(0.0);
    float wsum = 0.0;
    for (int i = -n; i <= n; i++) {
        float w = exp(-float(i * i) / (2.0 * sigma * sigma));
        sum += w * at(vPx + vec2(0.0, float(i)));
        wsum += w;
    }
    return sum / wsum;
}
