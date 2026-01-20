import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls'
import Stats from 'three/examples/jsm/libs/stats.module'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader'
// import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader'
import useTransformControls from './useTransformControls'
import GUI from 'three/examples/jsm/libs/lil-gui.module.min'
import { gsap } from 'gsap'
import { useComposerHook } from './useComposer'
const gsapTimeLine = gsap.timeline()

declare global {
    interface Window {
        showOpenFilePicker: (options?: {
            types?: {
                description?: string,
                accept: Record<string, string[]>
            }[],
            multiple?: boolean
        }) => Promise<FileSystemFileHandle[]>;
        showDirectoryPicker: (options?: { startIn?: string }) => Promise<FileSystemDirectoryHandle[]>;
    }
}

const header = document.querySelector('.header') as HTMLElement
const dropZone = document.getElementById('dropZone') as HTMLElement
const mainContent = document.querySelector('.main-content') as HTMLElement
const viewerContainer = document.getElementById('viewerContainer') as HTMLElement
const loadingOverlay = document.getElementById('loadingOverlay') as HTMLElement | null
const loadingTextEl = document.getElementById('loadingText') as HTMLElement | null

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault()
})

dropZone.addEventListener('drop', async (event: DragEvent) => {
    event.preventDefault();
    const files = event.dataTransfer?.files;
    const items = event.dataTransfer?.items;
    if (files) {
        const promises = []
        if (items && items.length > 0) {
            for (const item of items) {
                const entry = item.webkitGetAsEntry() as FileSystemFileEntry | FileSystemDirectoryEntry | null;
                if (!entry) continue
                promises.push(readFiles(entry))
            }
        }
        const resultFiles = await Promise.all(promises)
        const allFiles = resultFiles.flat()

        console.log('[ All files ] >', allFiles);
        renderScene(allFiles)
    }
})

dropZone.addEventListener('click', async () => {
    try {
        if ('showOpenFilePicker' in window) {
            const fileHandles = await window.showOpenFilePicker({ multiple: true });
            const files = await Promise.all(fileHandles.map(handle => handle.getFile()));
            console.log('[ All files ] >', files);
            renderScene(files)
            // return files;
        } else {
            console.error('Browser does not support showOpenFilePicker');
        }
    } catch (err) {
        console.error('Failed to select file:', err);
    }
})

window.addEventListener('resize', () => {
    const targetDom = document.getElementById('viewerContainer') as HTMLElement
    if (!targetDom) return
    const containerWidth = targetDom.clientWidth
    const containerHeight = targetDom.clientHeight
    renderer.setSize(containerWidth, containerHeight)
    camera.updateProjectionMatrix()
    renderer.setSize(containerWidth, containerHeight)
    if (composerApi) {
        composerApi.resize(containerWidth, containerHeight)
    }
})

let gui: GUI | null = null
function showEditor(length: number = 10) {
    if (!mapControls) return
    const { remove, getGui } = useTransformControls({
        renderer: renderer,
        camera: camera,
        scene: scene,
        controls: mapControls,
        length: length,
    })
    gui = getGui()

    return remove
}

async function readFiles(entry: FileSystemEntry | FileSystemFileEntry | FileSystemDirectoryEntry) {
    if (entry.isDirectory) {
        console.log('======Directory==========');
        let directoryEntry = entry as FileSystemDirectoryEntry;
        let directoryReader = directoryEntry.createReader();
        const entries = await new Promise((resolve: (entries: FileSystemEntry[]) => void, reject: (error: Error) => void) => {
            directoryReader.readEntries((entries) => {
                resolve(entries)
            }, () => {
                reject(new Error('Failed to read directory'))
            })
        })
        let files = [] as File[]
        for (const entry of entries) {
            const resultFiles = await readFiles(entry)
            files = files.concat(resultFiles)
        }
        return files
    } else {
        console.log('======File==========');
        let fileEntry = entry as FileSystemFileEntry;
        const file = await new Promise((resolve: (file: File) => void, reject: (error: Error) => void) => {
            fileEntry.file((file) => {
                resolve(file)
            }, () => {
                reject(new Error('Failed to read file'))
            })
        })
        return [file]
    }
}

function renderScene(files: File[]) {
    const fileUrls = getFileUrls(files)
    //Show 3D scene
    viewerContainer.classList.add('active')
    mainContent.style.display = 'none'
    header.style.display = 'none'
    if (loadingOverlay) loadingOverlay.classList.add('active')
    if (loadingTextEl) loadingTextEl.textContent = 'Preparing to render...'
    setTimeout(() => {
        initThreeScene(fileUrls)
    }, 100)
}

function getFileUrls(files: File[]) {
    const FileMap = new Map()

    for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const ext = file.name.split('.').pop() || ''

        if (!['glb', 'gltf'].includes(ext)) {
            continue
        }

        const Url = FileMap.get(file.name)
        if (!Url) {
            const fileUrl = URL.createObjectURL(file)
            FileMap.set(file.name, fileUrl)
        }
    }

    return Array.from(FileMap.values())
}

const containerWidth = viewerContainer.clientWidth
const containerHeight = viewerContainer.clientHeight

const scene = new THREE.Scene()
const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    logarithmicDepthBuffer: true,
    preserveDrawingBuffer: true
})
const camera = new THREE.PerspectiveCamera(60, containerWidth / containerHeight, 0.1, 10000)
let mapControls: MapControls | null = null
const modelGroup = new THREE.Group()
scene.add(modelGroup)
let composerApi: ReturnType<typeof useComposerHook> | null = null

const stats = new Stats()
stats.dom.style.position = 'absolute';
stats.dom.style.top = '0px';
stats.dom.style.left = '0px';
stats.dom.style.visibility = 'hidden'
document.body.appendChild(stats.dom);

let envMapTexture: THREE.Texture | null = null

async function initEnvMap() {
    return new Promise((resolve, _reject) => {
        // Create a PMREMGenerator to generate environment map
        var pmremGenerator = new THREE.PMREMGenerator(renderer!);
        pmremGenerator.compileEquirectangularShader();

        // const hdrLoader = new RGBELoader()
        const hdrLoader = new HDRLoader()

        hdrLoader.load('hdr/rostock_laage_airport_2k_blurred_cold.hdr', function (texture) {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.mapping = THREE.EquirectangularReflectionMapping;
            // Process texture via PMREMGenerator to generate environment map
            envMapTexture = pmremGenerator.fromEquirectangular(texture).texture;
            scene.environment = envMapTexture;
            scene.environmentIntensity = 0.5
            // scene.background = envMapTexture
            // Release PMREMGenerator resources
            pmremGenerator.dispose();
        },
            undefined, // onProgress callback
            (error) => {
                console.error('Failed to load environment map:', error);
                resolve('Failed to load environment map');
            });
    })
}

function animate() {
    camera.updateProjectionMatrix()
    mapControls?.update()
    stats.update()
    if (composerApi) {
        composerApi.composer.render()
    } else {
        renderer.render(scene, camera)
    }
}

const loader = new GLTFLoader()
const dracoLoader = new DRACOLoader()
dracoLoader.setDecoderPath('draco/gltf/')
loader.setDRACOLoader(dracoLoader)


async function loadModels(urls: string[]) {
    let count = urls.length, finished = 0
    return new Promise((resolve, reject) => {
        for (const url of urls) {
            loader.load(url, (gltf) => {
                console.log(`${url} scene`, gltf.scene);

                doAfterLoad(gltf.scene, url)

                modelGroup.add(gltf.scene)
                finished++
                if (loadingTextEl) {
                    loadingTextEl.textContent = `Loading models (${finished}/${count})...`
                }
                if (finished === count) {
                    resolve('Model loading completed')
                }
            }, (xhr) => {
                if (xhr && typeof xhr.loaded === 'number' && typeof xhr.total === 'number' && xhr.total > 0) {
                    const percent = Math.min(99, Math.floor((xhr.loaded / xhr.total) * 100))
                    if (loadingTextEl) {
                        loadingTextEl.textContent = `Loading models (${finished}/${count})... ${percent}%`
                    }
                }
            }, (error) => {
                console.log(`[ ${url} ] > ${error}`)
                if (loadingTextEl) loadingTextEl.textContent = 'Model loading failed, please try again'
                reject(error)
            })
        }
    })
}

// Calculate model bounding box center and automatically adjust camera view and clipping planes
let getCenterFromBounding = () => {
    // Calculate bounding box of the model group
    const box = new THREE.Box3().setFromObject(modelGroup)
    if (box.isEmpty()) {
        // If bounding box is empty, warn and skip centering
        console.warn('Bounding box is empty; skip centering')
        return
    }
    // Get center point of bounding box
    const center = new THREE.Vector3()
    box.getCenter(center)
    // Get bounding sphere and radius
    const sphere = new THREE.Sphere()
    box.getBoundingSphere(sphere)
    // Prevent radius from being 0, minimum value 0.001
    const radius = Math.max(sphere.radius, 0.001)

    // Calculate camera vertical FOV (in radians)
    const verticalFov = THREE.MathUtils.degToRad(camera.fov)
    // Get camera aspect ratio, prevent it from being 0
    const aspect = Math.max(0.0001, camera.aspect)
    // Calculate distance to model based on vertical FOV
    const distanceV = radius / Math.tan(verticalFov / 2)
    // Calculate horizontal FOV
    const horizFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect)
    // Calculate distance to model based on horizontal FOV
    const distanceH = radius / Math.tan(horizFov / 2)
    // Take the larger distance and scale up appropriately to ensure model is fully visible
    const distance = Math.max(distanceV, distanceH) * 1.1

    // 设置控制器的目标点为模型中心
    if (mapControls) {
        mapControls.target.copy(center)
        mapControls.update()
    }
    // 设定相机视角方向（可根据需求调整方向）
    const viewDir = new THREE.Vector3(1, 1, 1).normalize()
    // 设置相机位置为中心点加上视角方向乘以距离
    camera.position.copy(center.clone().add(viewDir.multiplyScalar(distance)))
    // 自动设置相机近裁剪面，防止过小
    camera.near = Math.max(0.1, distance / 1000)
    // 自动设置相机远裁剪面，保证场景完整
    camera.far = Math.max(camera.near + 10, distance * 1000)
    // 相机朝向模型中心
    camera.lookAt(center)
    // 更新相机投影矩阵
    camera.updateProjectionMatrix()
}

function addEventListener() {
    document.addEventListener('keydown', (e) => {
        if (e.code === 'Space') {
            console.log('cameraPosition', camera.position);
            console.log('MapControls.target', mapControls?.target);
        }
    })
}

let axisHelper: THREE.AxesHelper | undefined
async function initThreeScene(urls: string[]) {
    const containerWidth = viewerContainer.clientWidth
    const containerHeight = viewerContainer.clientHeight

    renderer.localClippingEnabled = true
    if (loadingTextEl) loadingTextEl.textContent = '正在初始化渲染器...'
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(containerWidth, containerHeight)
    renderer.shadowMap.enabled = true // 渲染器阴影渲染
    renderer.shadowMap.type = THREE.PCFSoftShadowMap // 阴影类型
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.8
    viewerContainer.appendChild(renderer.domElement)


    camera.aspect = containerWidth / containerHeight
    camera.position.set(0, 0, 10)
    camera.lookAt(0, 0, 0)
    camera.layers.enableAll();

    axisHelper = new THREE.AxesHelper(10)
    scene.add(axisHelper)

    mapControls = new MapControls(camera, renderer.domElement)
    mapControls.enableDamping = false
    mapControls.screenSpacePanning = false

    // composerApi = useComposerHook({
    //     renderer,
    //     scene,
    //     camera,
    //     containerWidth,
    //     containerHeight,
    //     highlightColor: '#0f0',
    // })

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.35) // 环境光
    scene.add(ambientLight)

    const directionalLight = new THREE.DirectionalLight(0xfffdf6, 2)
    directionalLight.position.set(300, 150, 200)
    directionalLight.castShadow = true
    directionalLight.shadow.mapSize.width = Math.pow(2, 13);
    directionalLight.shadow.mapSize.height = Math.pow(2, 13);
    directionalLight.shadow.blurSamples = 8; // 增加模糊采样数量以获得更柔和的阴影边缘
    const length = 200
    directionalLight.shadow.camera.left = -length
    directionalLight.shadow.camera.right = length
    directionalLight.shadow.camera.top = length
    directionalLight.shadow.camera.bottom = -length
    directionalLight.shadow.camera.far = 500
    directionalLight.shadow.camera.near = 300
    directionalLight.shadow.radius = 2
    directionalLight.shadow.bias = -0.0015
    scene.add(directionalLight)

    //初始化背景
    initEnvMap()
    addEventListener()
    showEditor(1)

    stats.dom.style.visibility = 'visible'
    viewerContainer.addEventListener('dblclick', addRaycaster)
    viewerContainer.addEventListener('contextmenu', contextmenuEvent)
    //控制拖拽时不触发点击事件
    viewerContainer.addEventListener('mousedown', (e: MouseEvent) => {
        [beforeX, beforeY] = [e.offsetX, e.offsetY]
    })
    viewerContainer.addEventListener('mouseup', (e: MouseEvent) => {
        [afterX, afterY] = [e.offsetX, e.offsetY]
    })

    try {
        if (loadingTextEl) loadingTextEl.textContent = `正在加载模型（0/${urls.length}）...`
        await loadModels(urls)

        scene.add(addLight())
        if (loadingTextEl) loadingTextEl.textContent = '正在计算视角...'
        getCenterFromBounding()
        if (loadingTextEl) loadingTextEl.textContent = '即将开始渲染...'
        renderer.setAnimationLoop(animate)
    } catch (e) {
        console.error('加载模型出错: ', e)
    } finally {
        if (loadingOverlay) loadingOverlay.classList.remove('active')
    }
}

/**防止拖拽事件触发点击事件 */
let beforeX: number, beforeY: number, afterX: number, afterY: number
function contextmenuEvent(event: MouseEvent) {
    if (Math.abs(afterX - beforeX) > 2 || Math.abs(afterY - beforeY) > 2) return
    return recoverMaterial()
}

const recoverMaterial = (includeOutline: boolean = false) => {
    if (!includeOutline) {
        //清除高亮描边
        if (composerApi && (composerApi as ReturnType<typeof useComposerHook>).outlinePass) {
            (composerApi as ReturnType<typeof useComposerHook>).outlinePass!.selectedObjects = []
        }
    }
}

const pos = new THREE.Vector3()
function addRaycaster(event: MouseEvent) {
    event.preventDefault()

    const mouse = new THREE.Vector2()
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1
    mouse.y = - (event.clientY / window.innerHeight) * 2 + 1
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(mouse, camera)
    const intersects = raycaster.intersectObjects(scene.children)
    if (intersects.length > 0) {
        const object = intersects[0].object
        console.log('射线拾取到物体：', object)

        object.getWorldPosition(pos)
        const unitVector = new THREE.Vector3().subVectors(pos, camera.position).normalize()
        const pos2 = pos.clone().add(unitVector.multiplyScalar(-3))

        if (!mapControls) return
        gsapTimeLine.kill()
        gsapTimeLine.to(camera.position, {
            x: pos2.x,
            y: pos2.y,
            z: pos2.z,
            duration: 0.5,
            ease: 'power2.inOut'
        })
        gsapTimeLine.to(mapControls!.target, {
            x: pos.x,
            y: pos.y,
            z: pos.z,
            duration: 0.5,
            ease: 'power2.inOut'
        })
        gsapTimeLine.play()

        highlightObject(object)
    }
}

function highlightObject(obj: THREE.Object3D) {
    if (composerApi && composerApi.outlinePass) {
        composerApi.outlinePass.selectedObjects = [obj]
    }
}

function addLight() {
    const lightBox = new THREE.Group()
    lightBox.name = 'lightBox'

    const directionalLight = new THREE.DirectionalLight(0xfffdf6, 0.9)
    directionalLight.position.set(-1600, 500, 1200)
    lightBox.add(directionalLight)
    // lightBox.add(new THREE.DirectionalLightHelper(directionalLight, 5));

    const directionalLight2 = new THREE.DirectionalLight(0xfffdf6, 0.5)
    directionalLight2.position.set(2000, 500, 1000)
    lightBox.add(directionalLight2)
    // lightBox.add(new THREE.DirectionalLightHelper(directionalLight2, 5));

    const directionalLight3 = new THREE.DirectionalLight(0xfffdf6, 0.4)
    directionalLight3.position.set(-800, 500, -2000)
    lightBox.add(directionalLight3)
    // lightBox.add(new THREE.DirectionalLightHelper(directionalLight3, 5));

    const directionalLight4 = new THREE.DirectionalLight(0xfffdf6, 0.2)
    directionalLight4.position.set(0, 500, 0)
    lightBox.add(directionalLight4)
    // lightBox.add(new THREE.DirectionalLightHelper(directionalLight4, 5));

    return lightBox
}

function doAfterLoad(group: THREE.Group, _url: string) {
    group.traverse(child => {
        if (child instanceof THREE.Mesh) {
            child.receiveShadow = true
            child.castShadow = true

            // if (!Array.isArray(child.material)) {
            //     const mat = child.material as THREE.MeshStandardMaterial
            //     mat.vertexColors = false
            //     if (mat.metalness === 1) mat.metalness = 0.5
            // } else {
            //     child.material.forEach(mat => {
            //         mat.vertexColors = false
            //         if (mat.metalness === 1) mat.metalness = 0.5
            //     })
            // }
        }
    })
}
