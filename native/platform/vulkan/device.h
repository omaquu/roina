// One owning SDL thread, one frame in flight. Linux and Windows Vulkan 1.1.
// Standard Blood mesh layout, Frame + Lighting UBOs and a model push constant.
#include <vulkan/vulkan.h>
#include "SDL_vulkan.h"
#include "spirv.h"

typedef struct {
    VkBuffer buffer;
    VkDeviceMemory memory;
    void *mapped;
    VkDeviceSize capacity;
} VBuffer;

typedef struct {
    VkImage image;
    VkDeviceMemory memory;
    VkImageView view;
} VImage;

enum { MAX_IMAGES = 16 };
enum { V_IDLE, V_STARTED, V_SCENE };
static struct {
    VkInstance instance;
    VkSurfaceKHR surface;
    VkPhysicalDevice gpu;
    VkPhysicalDeviceMemoryProperties heaps;
    VkDevice device;
    VkQueue queue;
    uint32_t family;
    VkCommandPool pool;
    VkCommandBuffer cmd;
    VkSemaphore available, complete;
    VkShaderModule vs, fs;
    VkDescriptorSetLayout bindings;
    VkDescriptorPool descriptors;
    VkDescriptorSet set;
    VkPipelineLayout layout;
    VkRenderPass pass;
    VkPipeline pipeline;
    VkSwapchainKHR chain;
    VkExtent2D extent;
    uint32_t images, index;
    VImage color[MAX_IMAGES], depth;
    VkFramebuffer frames[MAX_IMAGES];
    VBuffer frame, lights, vertices[MESH_LIMIT], read;
    int used[MESH_LIMIT], recording, failed, can_capture;
} vk;

#define VCHECK(call) do { VkResult status_ = (call); if (status_ != VK_SUCCESS) { \
    fprintf(stderr, "Vulkan %s failed (%d)\n", #call, (int)status_); return 0; } } while (0)

static int v_memory(VkMemoryRequirements req, VkMemoryPropertyFlags flags, VkDeviceMemory *out) {
    for (uint32_t i = 0; i < vk.heaps.memoryTypeCount; ++i) {
        if ((req.memoryTypeBits & (1u << i)) &&
            (vk.heaps.memoryTypes[i].propertyFlags & flags) == flags) {
            VkMemoryAllocateInfo info = { .sType=VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO,
                .allocationSize=req.size, .memoryTypeIndex=i };
            VCHECK(vkAllocateMemory(vk.device, &info, NULL, out));
            return 1;
        }
    }
    return 0;
}

static void v_release(VBuffer *b) {
    if (b->mapped) vkUnmapMemory(vk.device,b->memory);
    vkDestroyBuffer(vk.device,b->buffer,NULL);
    vkFreeMemory(vk.device,b->memory,NULL);
    *b = (VBuffer){0};
}

static int v_buffer(VBuffer *b, VkDeviceSize size, VkBufferUsageFlags usage) {
    if (size <= b->capacity) return 1;
    v_release(b);
    VkBufferCreateInfo info = { .sType=VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO, .size=size, .usage=usage };
    VCHECK(vkCreateBuffer(vk.device,&info,NULL,&b->buffer));
    VkMemoryRequirements req;
    vkGetBufferMemoryRequirements(vk.device,b->buffer,&req);
    if (!v_memory(req,VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT|VK_MEMORY_PROPERTY_HOST_COHERENT_BIT,&b->memory)) return 0;
    VCHECK(vkBindBufferMemory(vk.device,b->buffer,b->memory,0));
    VCHECK(vkMapMemory(vk.device,b->memory,0,size,0,&b->mapped));
    b->capacity = size;
    return 1;
}

static int v_image(VImage *target, VkFormat format, VkImageAspectFlags aspect, VkImageUsageFlags use,
                   VkExtent2D extent) {
    if (!target->image) {
        VkImageCreateInfo image = { .sType=VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO, .imageType=VK_IMAGE_TYPE_2D,
            .format=format, .extent={extent.width,extent.height,1}, .mipLevels=1, .arrayLayers=1,
            .samples=VK_SAMPLE_COUNT_1_BIT, .usage=use };
        VCHECK(vkCreateImage(vk.device,&image,NULL,&target->image));
        VkMemoryRequirements req;
        vkGetImageMemoryRequirements(vk.device,target->image,&req);
        if (!v_memory(req,VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT,&target->memory)) return 0;
        VCHECK(vkBindImageMemory(vk.device,target->image,target->memory,0));
    }
    VkImageViewCreateInfo view = { .sType=VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO, .image=target->image,
        .viewType=VK_IMAGE_VIEW_TYPE_2D, .format=format, .subresourceRange={aspect,0,1,0,1} };
    VCHECK(vkCreateImageView(vk.device,&view,NULL,&target->view));
    return 1;
}

static void v_free_image(VImage *target, int owned) {
    vkDestroyImageView(vk.device,target->view,NULL);
    if (owned) vkDestroyImage(vk.device,target->image,NULL);
    vkFreeMemory(vk.device,target->memory,NULL);
    *target = (VImage){0};
}

static void v_targets_close(void) {
    for (unsigned i=0; i<MAX_IMAGES; ++i) {
        vkDestroyFramebuffer(vk.device,vk.frames[i],NULL);
        vk.frames[i] = VK_NULL_HANDLE;
        v_free_image(&vk.color[i],!vk.surface);
    }
    v_free_image(&vk.depth,1);
    if (vk.chain) vkDestroySwapchainKHR(vk.device,vk.chain,NULL);
    vk.chain = VK_NULL_HANDLE;
}

static void v_size(int *w, int *h) {
    if (vk.surface) SDL_Vulkan_GetDrawableSize(host.window,w,h);
    else SDL_GetWindowSize(host.window,w,h);
}

static int v_targets(int w, int h) {
    v_targets_close();
    if (w <= 0 || h <= 0) return 0;
    vk.extent = (VkExtent2D){(uint32_t)w,(uint32_t)h};
    vk.images = 1;
    vk.can_capture = 1;
    const VkImageUsageFlags usage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT;
    if (vk.surface) {
        VkSurfaceCapabilitiesKHR caps;
        VCHECK(vkGetPhysicalDeviceSurfaceCapabilitiesKHR(vk.gpu,vk.surface,&caps));
        if (caps.currentExtent.width != UINT32_MAX) vk.extent = caps.currentExtent;
        if (!vk.extent.width || !vk.extent.height) return 0;
        vk.can_capture = !!(caps.supportedUsageFlags & VK_IMAGE_USAGE_TRANSFER_SRC_BIT);
        uint32_t count = caps.minImageCount+1;
        if (caps.maxImageCount && count > caps.maxImageCount) count = caps.maxImageCount;
        VkSwapchainCreateInfoKHR info = { .sType=VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR,
            .surface=vk.surface, .minImageCount=count, .imageFormat=VK_FORMAT_B8G8R8A8_UNORM,
            .imageColorSpace=VK_COLOR_SPACE_SRGB_NONLINEAR_KHR, .imageExtent=vk.extent, .imageArrayLayers=1,
            .imageUsage=usage & caps.supportedUsageFlags, .preTransform=caps.currentTransform,
            .compositeAlpha=VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR, .presentMode=VK_PRESENT_MODE_FIFO_KHR, .clipped=VK_TRUE };
        VCHECK(vkCreateSwapchainKHR(vk.device,&info,NULL,&vk.chain));
        VkImage images[MAX_IMAGES];
        vk.images = MAX_IMAGES;
        VCHECK(vkGetSwapchainImagesKHR(vk.device,vk.chain,&vk.images,images));
        for (unsigned i=0; i<vk.images; ++i) vk.color[i].image=images[i];
    }
    if (!v_image(&vk.depth,VK_FORMAT_D32_SFLOAT,VK_IMAGE_ASPECT_DEPTH_BIT,VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT,vk.extent)) return 0;
    for (unsigned i=0; i<vk.images; ++i) {
        if (!v_image(&vk.color[i],VK_FORMAT_B8G8R8A8_UNORM,VK_IMAGE_ASPECT_COLOR_BIT,usage,vk.extent)) return 0;
        VkImageView views[] = {vk.color[i].view,vk.depth.view};
        VkFramebufferCreateInfo info = { .sType=VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO,
            .renderPass=vk.pass, .attachmentCount=2, .pAttachments=views,
            .width=vk.extent.width, .height=vk.extent.height, .layers=1 };
        VCHECK(vkCreateFramebuffer(vk.device,&info,NULL,&vk.frames[i]));
    }
    return 1;
}

static int v_start(void);
static void v_emit(int id,const float *model);
#ifdef ROINA_SHADOW
#include "sun.h"
#endif

static int v_pipeline(void) {
    VkAttachmentDescription attachments[] = {
        { .format=VK_FORMAT_B8G8R8A8_UNORM, .samples=VK_SAMPLE_COUNT_1_BIT, .loadOp=VK_ATTACHMENT_LOAD_OP_CLEAR,
          .storeOp=VK_ATTACHMENT_STORE_OP_STORE, .finalLayout=VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL },
        { .format=VK_FORMAT_D32_SFLOAT, .samples=VK_SAMPLE_COUNT_1_BIT, .loadOp=VK_ATTACHMENT_LOAD_OP_CLEAR,
          .storeOp=VK_ATTACHMENT_STORE_OP_DONT_CARE, .finalLayout=VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL }
    };
    VkAttachmentReference color={0,VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL};
    VkAttachmentReference depth={1,VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL};
    VkSubpassDescription sub = { .pipelineBindPoint=VK_PIPELINE_BIND_POINT_GRAPHICS,
        .colorAttachmentCount=1, .pColorAttachments=&color, .pDepthStencilAttachment=&depth };
    // Chain the acquire semaphore wait to the automatic first layout
    // transition. The implicit external dependency starts at TOP_OF_PIPE,
    // before our COLOR_ATTACHMENT_OUTPUT wait, and can race presentation.
    VkSubpassDependency acquire = {
        .srcSubpass=VK_SUBPASS_EXTERNAL, .dstSubpass=0,
        .srcStageMask=VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT,
        .dstStageMask=VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT |
                      VK_PIPELINE_STAGE_EARLY_FRAGMENT_TESTS_BIT |
                      VK_PIPELINE_STAGE_LATE_FRAGMENT_TESTS_BIT,
        .dstAccessMask=VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT |
                       VK_ACCESS_DEPTH_STENCIL_ATTACHMENT_READ_BIT |
                       VK_ACCESS_DEPTH_STENCIL_ATTACHMENT_WRITE_BIT
    };
    VkRenderPassCreateInfo render = { .sType=VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO,
        .attachmentCount=2, .pAttachments=attachments, .subpassCount=1, .pSubpasses=&sub,
        .dependencyCount=1, .pDependencies=&acquire };
    VCHECK(vkCreateRenderPass(vk.device,&render,NULL,&vk.pass));

    VkDescriptorSetLayoutBinding bindings[] = {
        {0,VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,1,VK_SHADER_STAGE_VERTEX_BIT|VK_SHADER_STAGE_FRAGMENT_BIT,NULL},
        {1,VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,1,VK_SHADER_STAGE_FRAGMENT_BIT,NULL},
#ifdef ROINA_SHADOW
        {2,VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,1,VK_SHADER_STAGE_VERTEX_BIT|VK_SHADER_STAGE_FRAGMENT_BIT,NULL},
        {3,VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,1,VK_SHADER_STAGE_FRAGMENT_BIT,NULL},
#endif
    };
    VkDescriptorSetLayoutCreateInfo layout = { .sType=VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO,
        .bindingCount=sizeof bindings/sizeof bindings[0], .pBindings=bindings };
    VCHECK(vkCreateDescriptorSetLayout(vk.device,&layout,NULL,&vk.bindings));
    VkPushConstantRange model = {VK_SHADER_STAGE_VERTEX_BIT,0,64};
    VkPipelineLayoutCreateInfo pipeline = { .sType=VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO,
        .setLayoutCount=1, .pSetLayouts=&vk.bindings, .pushConstantRangeCount=1, .pPushConstantRanges=&model };
    VCHECK(vkCreatePipelineLayout(vk.device,&pipeline,NULL,&vk.layout));
    VkDescriptorPoolSize sizes[] = {
#ifdef ROINA_SHADOW
        {VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,3}, {VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER,1}
#else
        {VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,2}
#endif
    };
    VkDescriptorPoolCreateInfo pool = { .sType=VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO,
        .maxSets=1, .poolSizeCount=sizeof sizes/sizeof sizes[0], .pPoolSizes=sizes };
    VCHECK(vkCreateDescriptorPool(vk.device,&pool,NULL,&vk.descriptors));
    VkDescriptorSetAllocateInfo alloc = { .sType=VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO,
        .descriptorPool=vk.descriptors, .descriptorSetCount=1, .pSetLayouts=&vk.bindings };
    VCHECK(vkAllocateDescriptorSets(vk.device,&alloc,&vk.set));
    if (!v_buffer(&vk.frame,FRAME_FLOATS*4,VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT) ||
        !v_buffer(&vk.lights,512,VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT)) return 0;
    memset(vk.lights.mapped,0,512);
    VkDescriptorBufferInfo buffers[] = {{vk.frame.buffer,0,FRAME_FLOATS*4},{vk.lights.buffer,0,512}};
    for (unsigned i=0; i<2; ++i) {
        VkWriteDescriptorSet write = { .sType=VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet=vk.set,
            .dstBinding=i, .descriptorCount=1, .descriptorType=VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER,
            .pBufferInfo=&buffers[i] };
        vkUpdateDescriptorSets(vk.device,1,&write,0,NULL);
    }
    VkShaderModuleCreateInfo shader = { .sType=VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO,
        .codeSize=sizeof vert, .pCode=vert };
    VCHECK(vkCreateShaderModule(vk.device,&shader,NULL,&vk.vs));
    shader.codeSize=sizeof frag;
    shader.pCode=frag;
    VCHECK(vkCreateShaderModule(vk.device,&shader,NULL,&vk.fs));
    VkPipelineShaderStageCreateInfo stages[] = {
        { .sType=VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage=VK_SHADER_STAGE_VERTEX_BIT, .module=vk.vs, .pName="main" },
        { .sType=VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage=VK_SHADER_STAGE_FRAGMENT_BIT, .module=vk.fs, .pName="main" }
    };
    VkVertexInputBindingDescription binding = {0,40,VK_VERTEX_INPUT_RATE_VERTEX};
    VkVertexInputAttributeDescription attrs[] = {{0,0,VK_FORMAT_R32G32B32_SFLOAT,0},
        {1,0,VK_FORMAT_R32G32B32_SFLOAT,12},{2,0,VK_FORMAT_R32G32B32A32_SFLOAT,24}};
    VkPipelineVertexInputStateCreateInfo inputs = { .sType=VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO,
        .vertexBindingDescriptionCount=1, .pVertexBindingDescriptions=&binding,
        .vertexAttributeDescriptionCount=3, .pVertexAttributeDescriptions=attrs };
    VkPipelineInputAssemblyStateCreateInfo assembly = { .sType=VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO,
        .topology=VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST };
    VkPipelineViewportStateCreateInfo vp = { .sType=VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO,
        .viewportCount=1, .scissorCount=1 };
    VkPipelineRasterizationStateCreateInfo raster = { .sType=VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO,
        .lineWidth=1 };
    VkPipelineMultisampleStateCreateInfo multi = { .sType=VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO,
        .rasterizationSamples=VK_SAMPLE_COUNT_1_BIT };
    VkPipelineDepthStencilStateCreateInfo z = { .sType=VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO,
        .depthTestEnable=VK_TRUE, .depthWriteEnable=VK_TRUE, .depthCompareOp=VK_COMPARE_OP_LESS_OR_EQUAL };
    VkPipelineColorBlendAttachmentState mask = { .colorWriteMask=15 };
    VkPipelineColorBlendStateCreateInfo blend = { .sType=VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO,
        .attachmentCount=1, .pAttachments=&mask };
    VkDynamicState states[] = {VK_DYNAMIC_STATE_VIEWPORT,VK_DYNAMIC_STATE_SCISSOR};
    VkPipelineDynamicStateCreateInfo dynamic = { .sType=VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO,
        .dynamicStateCount=2, .pDynamicStates=states };
    VkGraphicsPipelineCreateInfo info = { .sType=VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO,
        .stageCount=2, .pStages=stages, .pVertexInputState=&inputs, .pInputAssemblyState=&assembly,
        .pViewportState=&vp, .pRasterizationState=&raster, .pMultisampleState=&multi,
        .pDepthStencilState=&z, .pColorBlendState=&blend, .pDynamicState=&dynamic, .layout=vk.layout, .renderPass=vk.pass };
    VCHECK(vkCreateGraphicsPipelines(vk.device,VK_NULL_HANDLE,1,&info,NULL,&vk.pipeline));
#ifdef ROINA_SHADOW
    if (!v_sun_pipeline(info)) return 0;
#endif
    return 1;
}

static void v_close(void) {
    if (vk.device) {
        vkDeviceWaitIdle(vk.device);
        vkDestroyCommandPool(vk.device,vk.pool,NULL);
        v_targets_close();
#ifdef ROINA_SHADOW
        v_sun_close();
#endif
        vkDestroyPipeline(vk.device,vk.pipeline,NULL);
        vkDestroyShaderModule(vk.device,vk.vs,NULL);
        vkDestroyShaderModule(vk.device,vk.fs,NULL);
        vkDestroyRenderPass(vk.device,vk.pass,NULL);
        vkDestroyPipelineLayout(vk.device,vk.layout,NULL);
        vkDestroyDescriptorPool(vk.device,vk.descriptors,NULL);
        vkDestroyDescriptorSetLayout(vk.device,vk.bindings,NULL);
        vkDestroySemaphore(vk.device,vk.available,NULL);
        vkDestroySemaphore(vk.device,vk.complete,NULL);
        for (int i=0; i<MESH_LIMIT; i++) v_release(&vk.vertices[i]);
        v_release(&vk.frame);
        v_release(&vk.lights);
        v_release(&vk.read);
        vkDestroyDevice(vk.device,NULL);
    }
    if (vk.surface) vkDestroySurfaceKHR(vk.instance,vk.surface,NULL);
    if (vk.instance) vkDestroyInstance(vk.instance,NULL);
    memset(&vk,0,sizeof vk);
}

static int v_choose(VkPhysicalDevice device) {
    VkPhysicalDeviceProperties props;
    vkGetPhysicalDeviceProperties(device,&props);
    if (props.apiVersion<VK_API_VERSION_1_1) return 0;
    VkFormatProperties format;
    vkGetPhysicalDeviceFormatProperties(device,VK_FORMAT_D32_SFLOAT,&format);
    if (!(format.optimalTilingFeatures & VK_FORMAT_FEATURE_DEPTH_STENCIL_ATTACHMENT_BIT)) return 0;
#ifdef ROINA_SHADOW
    if (!(format.optimalTilingFeatures & VK_FORMAT_FEATURE_SAMPLED_IMAGE_BIT)) return 0;
#endif
    if (vk.surface) {
        VkSurfaceFormatKHR formats[128];
        uint32_t count=128;
        VCHECK(vkGetPhysicalDeviceSurfaceFormatsKHR(device,vk.surface,&count,formats));
        int compatible=0;
        for (unsigned i=0; i<count; i++)
            if (formats[i].format==VK_FORMAT_B8G8R8A8_UNORM &&
                formats[i].colorSpace==VK_COLOR_SPACE_SRGB_NONLINEAR_KHR) compatible=1;
        if (!compatible) return 0;
    }
    VkQueueFamilyProperties queues[64];
    uint32_t count=64;
    vkGetPhysicalDeviceQueueFamilyProperties(device,&count,queues);
    for (unsigned i=0; i<count; i++) {
        if (!(queues[i].queueFlags & VK_QUEUE_GRAPHICS_BIT)) continue;
        VkBool32 supported = VK_TRUE;
        if (vk.surface) VCHECK(vkGetPhysicalDeviceSurfaceSupportKHR(device,i,vk.surface,&supported));
        if (!supported) continue;
        vk.gpu=device;
        vk.family=i;
        fprintf(stderr,"Vulkan 1.1, %s, %s\n",props.deviceName,vk.surface ? "SDL swapchain" : "offscreen");
        return 1;
    }
    return 0;
}

static int v_open(int w, int h) {
    const char *opt = SDL_getenv("ROINA_VK_HEADLESS");
    int headless = opt && !strcmp(opt,"1");
    Uint32 flags = headless ? SDL_WINDOW_HIDDEN : SDL_WINDOW_VULKAN|SDL_WINDOW_RESIZABLE|SDL_WINDOW_ALLOW_HIGHDPI;
    host.window=SDL_CreateWindow("Roina",SDL_WINDOWPOS_CENTERED,SDL_WINDOWPOS_CENTERED,w,h,flags);
    if (!host.window) return 0;
    const char *extensions[32];
    unsigned count=0;
    if (!headless && (!SDL_Vulkan_GetInstanceExtensions(host.window,&count,NULL) || count>32 ||
        !SDL_Vulkan_GetInstanceExtensions(host.window,&count,extensions))) return 0;
    VkApplicationInfo app={ .sType=VK_STRUCTURE_TYPE_APPLICATION_INFO, .pApplicationName="Roina",
        .apiVersion=VK_API_VERSION_1_1 };
    VkInstanceCreateInfo instance={ .sType=VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO, .pApplicationInfo=&app,
        .enabledExtensionCount=count, .ppEnabledExtensionNames=extensions };
    VCHECK(vkCreateInstance(&instance,NULL,&vk.instance));
    if (!headless && !SDL_Vulkan_CreateSurface(host.window,vk.instance,&vk.surface)) return 0;
    VkPhysicalDevice devices[32];
    uint32_t size=32;
    VCHECK(vkEnumeratePhysicalDevices(vk.instance,&size,devices));
    for (unsigned i=0; i<size; i++) if (v_choose(devices[i])) break;
    if (!vk.gpu) return 0;
    vkGetPhysicalDeviceMemoryProperties(vk.gpu,&vk.heaps);
    float priority=1.0f;
    VkDeviceQueueCreateInfo queue={ .sType=VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO,
        .queueFamilyIndex=vk.family, .queueCount=1, .pQueuePriorities=&priority };
    const char *swap=VK_KHR_SWAPCHAIN_EXTENSION_NAME;
    VkDeviceCreateInfo device={ .sType=VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO,
        .queueCreateInfoCount=1, .pQueueCreateInfos=&queue, .enabledExtensionCount=vk.surface ? 1u : 0u,
        .ppEnabledExtensionNames=&swap };
    VCHECK(vkCreateDevice(vk.gpu,&device,NULL,&vk.device));
    vkGetDeviceQueue(vk.device,vk.family,0,&vk.queue);
    VkCommandPoolCreateInfo pool={ .sType=VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO,
        .flags=VK_COMMAND_POOL_CREATE_RESET_COMMAND_BUFFER_BIT, .queueFamilyIndex=vk.family };
    VCHECK(vkCreateCommandPool(vk.device,&pool,NULL,&vk.pool));
    VkCommandBufferAllocateInfo alloc={ .sType=VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO,
        .commandPool=vk.pool, .commandBufferCount=1, .level=VK_COMMAND_BUFFER_LEVEL_PRIMARY };
    VCHECK(vkAllocateCommandBuffers(vk.device,&alloc,&vk.cmd));
    VkSemaphoreCreateInfo sem={ .sType=VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO };
    VCHECK(vkCreateSemaphore(vk.device,&sem,NULL,&vk.available));
    VCHECK(vkCreateSemaphore(vk.device,&sem,NULL,&vk.complete));
    v_size(&w,&h);
    return v_pipeline() && v_targets(w,h);
}

// Begin one command buffer for all passes. Keep vk.used live through
// the whole frame so later uploads cannot invalidate a recorded caster.
static int v_start(void) {
    if (!vk.device || vk.failed || vk.recording) return 0;
    int w,h;
    v_size(&w,&h);
    if ((uint32_t)w!=vk.extent.width || (uint32_t)h!=vk.extent.height)
        if (!v_targets(w,h)) return 0;
    if (vk.surface) {
        VkResult acquire=vkAcquireNextImageKHR(vk.device,vk.chain,UINT64_MAX,vk.available,VK_NULL_HANDLE,&vk.index);
        if (acquire==VK_ERROR_OUT_OF_DATE_KHR) {
            v_size(&w,&h);
            if (!v_targets(w,h)) return 0;
            acquire=vkAcquireNextImageKHR(vk.device,vk.chain,UINT64_MAX,vk.available,VK_NULL_HANDLE,&vk.index);
        }
        if (acquire!=VK_SUBOPTIMAL_KHR && acquire!=VK_SUCCESS) return 0;
    }
    memset(vk.used,0,sizeof vk.used);
    VkCommandBufferBeginInfo begin={ .sType=VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO,
        .flags=VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT };
    VCHECK(vkBeginCommandBuffer(vk.cmd,&begin));
    vk.recording=V_STARTED;
    return 1;
}

static int v_begin(const float *frame,size_t n) {
    if (vk.failed || !frame || n!=FRAME_FLOATS) return 0;
#ifdef ROINA_SHADOW
    // shadow_pass starts the frame even when sunlight is off.
    if (vk.recording!=V_STARTED) return 0;
#else
    if (!v_start()) return 0;
#endif
    memcpy(vk.frame.mapped,frame,4*FRAME_FLOATS);
    VkClearValue clears[2] = {{.color={{0,0,0,1}}},{.depthStencil={1,0}}};
    VkRect2D rect={{0,0},vk.extent};
    VkRenderPassBeginInfo pass={ .sType=VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO,
        .renderPass=vk.pass, .framebuffer=vk.frames[vk.index], .renderArea=rect,
        .clearValueCount=2, .pClearValues=clears };
    vkCmdBeginRenderPass(vk.cmd,&pass,VK_SUBPASS_CONTENTS_INLINE);
    VkViewport vp={0,0,(float)vk.extent.width,(float)vk.extent.height,0,1};
    vkCmdSetViewport(vk.cmd,0,1,&vp);
    vkCmdSetScissor(vk.cmd,0,1,&rect);
    vkCmdBindPipeline(vk.cmd,VK_PIPELINE_BIND_POINT_GRAPHICS,vk.pipeline);
    vkCmdBindDescriptorSets(vk.cmd,VK_PIPELINE_BIND_POINT_GRAPHICS,vk.layout,0,1,&vk.set,0,NULL);
    vk.recording=V_SCENE;
    return 1;
}

static void v_emit(int id,const float *model) {
    VkDeviceSize offset=0;
    vkCmdBindVertexBuffers(vk.cmd,0,1,&vk.vertices[id].buffer,&offset);
    vkCmdPushConstants(vk.cmd,vk.layout,VK_SHADER_STAGE_VERTEX_BIT,0,64,model);
    vkCmdDraw(vk.cmd,(uint32_t)host.mesh[id].count,1,0,0);
    vk.used[id]=1;
    if (host.profile.active) ++host.profile.draws;
}

static int v_draw(int id,const float *model,size_t n) {
    if (vk.recording!=V_SCENE || id<0 || id>=MESH_LIMIT || !host.mesh[id].count || !model || n!=16) return 0;
    v_emit(id,model);
    return 1;
}

static int v_finish(int capture) {
    if (vk.failed || vk.recording!=V_SCENE || (capture && !vk.can_capture)) return 0;
    vkCmdEndRenderPass(vk.cmd);
    VkImageMemoryBarrier barrier={ .sType=VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER,
        .srcAccessMask=VK_ACCESS_COLOR_ATTACHMENT_WRITE_BIT, .oldLayout=VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL,
        .srcQueueFamilyIndex=VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex=VK_QUEUE_FAMILY_IGNORED,
        .image=vk.color[vk.index].image, .subresourceRange={VK_IMAGE_ASPECT_COLOR_BIT,0,1,0,1} };
    VkPipelineStageFlags stage=VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT;
    if (capture) {
        if (!v_buffer(&vk.read,4ull*vk.extent.width*vk.extent.height,VK_BUFFER_USAGE_TRANSFER_DST_BIT)) return 0;
        barrier.newLayout=VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL;
        barrier.dstAccessMask=VK_ACCESS_TRANSFER_READ_BIT;
        vkCmdPipelineBarrier(vk.cmd,stage,VK_PIPELINE_STAGE_TRANSFER_BIT,0,0,NULL,0,NULL,1,&barrier);
        VkBufferImageCopy copy={ .imageSubresource={VK_IMAGE_ASPECT_COLOR_BIT,0,0,1},
            .imageExtent={vk.extent.width,vk.extent.height,1} };
        vkCmdCopyImageToBuffer(vk.cmd,barrier.image,barrier.newLayout,vk.read.buffer,1,&copy);
        VkMemoryBarrier read={ .sType=VK_STRUCTURE_TYPE_MEMORY_BARRIER, .srcAccessMask=VK_ACCESS_TRANSFER_WRITE_BIT,
            .dstAccessMask=VK_ACCESS_HOST_READ_BIT };
        vkCmdPipelineBarrier(vk.cmd,VK_PIPELINE_STAGE_TRANSFER_BIT,VK_PIPELINE_STAGE_HOST_BIT,0,1,&read,0,NULL,0,NULL);
        stage=VK_PIPELINE_STAGE_TRANSFER_BIT;
        barrier.oldLayout=barrier.newLayout;
        barrier.srcAccessMask=VK_ACCESS_TRANSFER_READ_BIT;
    }
    if (vk.surface) {
        barrier.newLayout=VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
        barrier.dstAccessMask=0;
        vkCmdPipelineBarrier(vk.cmd,stage,VK_PIPELINE_STAGE_BOTTOM_OF_PIPE_BIT,0,0,NULL,0,NULL,1,&barrier);
    }
    VCHECK(vkEndCommandBuffer(vk.cmd));
    VkPipelineStageFlags wait=VK_PIPELINE_STAGE_COLOR_ATTACHMENT_OUTPUT_BIT;
    VkSubmitInfo submit={ .sType=VK_STRUCTURE_TYPE_SUBMIT_INFO, .waitSemaphoreCount=vk.surface?1u:0u,
        .pWaitSemaphores=&vk.available, .pWaitDstStageMask=&wait, .commandBufferCount=1,
        .pCommandBuffers=&vk.cmd, .signalSemaphoreCount=vk.surface?1u:0u, .pSignalSemaphores=&vk.complete };
    VCHECK(vkQueueSubmit(vk.queue,1,&submit,VK_NULL_HANDLE));
    VkResult shown=VK_SUCCESS;
    if (vk.surface) {
        VkPresentInfoKHR present={ .sType=VK_STRUCTURE_TYPE_PRESENT_INFO_KHR,
            .waitSemaphoreCount=1, .pWaitSemaphores=&vk.complete, .swapchainCount=1,
            .pSwapchains=&vk.chain, .pImageIndices=&vk.index };
        shown=vkQueuePresentKHR(vk.queue,&present);
    }
    // Complete this submission before reusing mutable Blood uploads, the
    // shared depth attachment, the command buffer or presentation semaphores.
    VCHECK(vkQueueWaitIdle(vk.queue));
    vk.recording=V_IDLE;
    if (shown==VK_ERROR_OUT_OF_DATE_KHR || shown==VK_SUBOPTIMAL_KHR) vk.extent.width=0;
    else if (shown!=VK_SUCCESS) return 0;
    return 1;
}

static int v_capture(void) {
    unsigned w=vk.extent.width,h=vk.extent.height;
    if (!v_finish(1)) return 0;
    unsigned char *in=vk.read.mapped, *out=in;
    for (size_t i=0; i<(size_t)w*h; i++,in+=4) {
        unsigned char r=in[2],g=in[1],b=in[0];
        *out++=r; *out++=g; *out++=b;
    }
    FILE *f=fopen("roina.ppm","wb");
    if (!f) return 0;
    int ok=fprintf(f,"P6\n%u %u\n255\n",w,h)>0 && fwrite(vk.read.mapped,3,(size_t)w*h,f)==(size_t)w*h;
    return !fclose(f) && ok;
}
#undef VCHECK
