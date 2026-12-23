// Chrome hands WebGPU only to a CPU adapter it knows as SwiftShader. Mesa's llvmpipe draws the game about five times faster
// (measured 2026-12-23, 4 cores: 14 s a shot against 75 s), so this library stands where Chrome looks for SwiftShader,
// passes every Vulkan call to Mesa's driver and answers only the device's identity itself. local-eyes.mjs builds it.
#define VK_NO_PROTOTYPES
#include <vulkan/vulkan.h>
#include <dlfcn.h>
#include <string.h>
static PFN_vkGetInstanceProcAddr real; static PFN_vkGetPhysicalDeviceProperties p1; static PFN_vkGetPhysicalDeviceProperties2 p2;
static void init(void){ if(!real){ void*h=dlopen("/usr/lib/x86_64-linux-gnu/libvulkan_lvp.so",RTLD_NOW|RTLD_LOCAL); real=(PFN_vkGetInstanceProcAddr)dlsym(h,"vk_icdGetInstanceProcAddr"); } }
static void fix(VkPhysicalDeviceProperties*p){ p->vendorID=0x1AE0; p->deviceID=0xC0DE; strcpy(p->deviceName,"llvmpipe as SwiftShader"); }
static VKAPI_ATTR void VKAPI_CALL g1(VkPhysicalDevice d,VkPhysicalDeviceProperties*p){ p1(d,p); fix(p);}
static void drv(void*n){ for(VkBaseOutStructure*s=n;s;s=s->pNext) if(s->sType==VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_DRIVER_PROPERTIES) ((VkPhysicalDeviceDriverProperties*)s)->driverID=VK_DRIVER_ID_GOOGLE_SWIFTSHADER; }
static VKAPI_ATTR void VKAPI_CALL g2(VkPhysicalDevice d,VkPhysicalDeviceProperties2*p){ p2(d,p); fix(&p->properties); drv(p->pNext);}
__attribute__((visibility("default"))) VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL vkGetInstanceProcAddr(VkInstance i,const char*n){ init();
 if(!strcmp(n,"vkGetInstanceProcAddr")) return (PFN_vkVoidFunction)vkGetInstanceProcAddr;
 PFN_vkVoidFunction f=real(i,n); if(!f) return f;
 if(!strcmp(n,"vkGetPhysicalDeviceProperties")){p1=(void*)f;return (PFN_vkVoidFunction)g1;}
 if(!strcmp(n,"vkGetPhysicalDeviceProperties2")||!strcmp(n,"vkGetPhysicalDeviceProperties2KHR")){p2=(void*)f;return (PFN_vkVoidFunction)g2;}
 return f;}
__attribute__((visibility("default"))) VKAPI_ATTR PFN_vkVoidFunction VKAPI_CALL vk_icdGetInstanceProcAddr(VkInstance i,const char*n){return vkGetInstanceProcAddr(i,n);}
