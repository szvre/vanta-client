// makes src/ from ../mod-bench: the same benchmark with the names of 26.x; the 1.21.11-only measuring parts become empty
import {readFileSync,writeFileSync,mkdirSync} from 'fs';import {dirname,join} from 'path';import {fileURLToPath} from 'url'
const OLD=/^26\.[12]$/.test(process.argv[3]??''),V261=process.argv[3]==='26.1' // 26.1 and 26.2 still use GLFW
const here=dirname(fileURLToPath(import.meta.url)),from=join(here,'../mod-bench/src/main'),to=join(here,process.argv[2]??'.','src/main');mkdirSync(join(to,'java/com/vantabench/mixin'),{recursive:true});mkdirSync(join(to,'resources'),{recursive:true})
let b=readFileSync(join(from,'java/com/vantabench/Bench.java'),'utf8')
for(const [a,c] of [[/\bmc\.screen\b/g,'mc.gui.screen()'],[/\bmc\.setScreen\(/g,'mc.gui.setScreen('],[/\bmc\.getOverlay\(\)/g,'mc.gui.overlay()'],[/mc\.options\.hideGui = false;/g,''],[/mc\.getMainRenderTarget\(\)/g,'mc.gameRenderer.mainRenderTarget()'],
[/new LevelSettings\(WORLD, GameType\.CREATIVE, false, Difficulty\.PEACEFUL, true, new GameRules\(data\.enabledFeatures\(\)\), data\)/g,'new LevelSettings(WORLD, GameType.CREATIVE, new LevelSettings.DifficultySettings(Difficulty.PEACEFUL, false, false), true, data)']].filter(([a])=>!V261||!/screen|setScreen|getOverlay|getMainRenderTarget/.test(a.source)))b=b.replace(a,c)
if(OLD)b=b.replace(/\t\to\.addProperty\("(sections|entities)".*\n/g,'')
writeFileSync(join(to,'java/com/vantabench/Bench.java'),b)
const stub=(n,x)=>writeFileSync(join(to,`java/com/vantabench/${n}.java`),`package com.vantabench;\nfinal class ${n} { ${x} }\n`)
stub('Feel','static void mood(String a, Object mc, String b) {} static void frame(Object mc) {}');stub('Joined','static void frame(long now) {}');stub('Share','static void set(String m) {}');stub('Passes','static final boolean ON = false; static void frame(boolean on) {} static com.google.gson.JsonObject result() { return null; }')
for(const n of ['MinecraftMixin','PongMixin'])writeFileSync(join(to,`java/com/vantabench/mixin/${n}.java`),readFileSync(join(from,`java/com/vantabench/mixin/${n}.java`),'utf8'))
writeFileSync(join(to,'resources/fabric.mod.json'),readFileSync(join(from,'resources/fabric.mod.json'),'utf8').replace('"~1.21.11"',OLD?'">=26.1 <26.3"':'">=26.3"').replace('">=21"','">=25"'))
writeFileSync(join(to,'resources/vantabench.mixins.json'),readFileSync(join(from,'resources/vantabench.mixins.json'),'utf8').replace(/"client": \[.*\]/,'"client": ["MinecraftMixin", "PongMixin"]').replace('JAVA_21','JAVA_25'))
b=readFileSync(join(to,'java/com/vantabench/Bench.java'),'utf8')
const G='org.lwjgl.glfw.GLFW.',V='org.lwjgl.sdl.SDLVideo.'
for(const [a,c] of [[/org\.lwjgl\.glfw\.GLFW\.glfwIconifyWindow\(/g,V+'SDL_MinimizeWindow('],[/org\.lwjgl\.glfw\.GLFW\.glfwRestoreWindow\(/g,V+'SDL_RestoreWindow('],[/org\.lwjgl\.glfw\.GLFW\.glfwMaximizeWindow\(/g,V+'SDL_MaximizeWindow('],
[/org\.lwjgl\.glfw\.GLFW\.glfwFocusWindow\(/g,V+'SDL_RaiseWindow('],[/org\.lwjgl\.glfw\.GLFW\.glfwSetWindowPos\(/g,V+'SDL_SetWindowPosition('],[/org\.lwjgl\.glfw\.GLFW\.glfwSetWindowSize\(mc\.getWindow\(\)\.handle\(\), /g,'mc.getWindow().setWindowed('],
[/org\.lwjgl\.glfw\.GLFW\.glfwGetWindowAttrib\((h|mc\.getWindow\(\)\.handle\(\)), org\.lwjgl\.glfw\.GLFW\.GLFW_ICONIFIED\)/g,'('+V+'SDL_GetWindowFlags($1) & '+V+'SDL_WINDOW_MINIMIZED)'],
[/(new net\.minecraft\.client\.input\.CharacterEvent\(.*), 0\)\);/g,'$1));'],[/\t\to\.addProperty\("(sections|entities)".*\n/g,''],[/mc\.level != null && mc\.gui\.screen\(\) == null\) \{/,"mc.level != null && mc.gui.screen() == null) {"]].filter(([a])=>!OLD||!/glfw/.test(a.source)))b=b.replace(a,c)
writeFileSync(join(to,'java/com/vantabench/Bench.java'),b)
