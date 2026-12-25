export function patchMaterial(material, name, uniforms, head, edits) {
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vWorld;\nvarying vec3 vLocal;",
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vLocal = transformed;
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>\nvarying vec3 vWorld;\nvarying vec3 vLocal;\n${head}`,
    );
    for (const [chunk, code] of Object.entries(edits)) {
      shader.fragmentShader = shader.fragmentShader.replace(
        `#include <${chunk}>`,
        `#include <${chunk}>\n${code}`,
      );
    }
  };
  return material;
}

export const SHADE_HEAD = `
  uniform sampler2D uShade;
  uniform float uShadeSpan;
`;

export const APPLY_SHADE = `
  vec4 shade = texture2D(uShade, vWorld.xz / uShadeSpan + 0.5);
  reflectedLight.directDiffuse *= shade.rgb;
  reflectedLight.directSpecular *= shade.rgb;
  reflectedLight.indirectDiffuse *= shade.a;
  reflectedLight.indirectSpecular *= mix(1.0, shade.a, 0.6);
`;
