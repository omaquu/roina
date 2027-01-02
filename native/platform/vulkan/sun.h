// One persistent, sampled depth attachment independent of swapchain size.
// Blood owns the light matrix, filter, coats and the ordered caster list.
static struct {
    VkExtent2D extent;
    VImage depth;
    VBuffer params;
    VkSampler sampler;
    VkFramebuffer target;
    VkRenderPass pass;
    VkPipeline pipeline;
    VkShaderModule vs, fs;
    int ready, readable;
} sun;

static void v_sun_close(void) {
    vkDestroyPipeline(vk.device,sun.pipeline,NULL);
    vkDestroyShaderModule(vk.device,sun.vs,NULL);
    vkDestroyShaderModule(vk.device,sun.fs,NULL);
    vkDestroyFramebuffer(vk.device,sun.target,NULL);
    vkDestroyRenderPass(vk.device,sun.pass,NULL);
    vkDestroySampler(vk.device,sun.sampler,NULL);
    v_release(&sun.params);
    v_free_image(&sun.depth,1);
    memset(&sun,0,sizeof sun);
}

static int v_sun_pipeline(VkGraphicsPipelineCreateInfo info) {
    VkAttachmentDescription attachment={
        .format=VK_FORMAT_D32_SFLOAT, .samples=VK_SAMPLE_COUNT_1_BIT,
        .loadOp=VK_ATTACHMENT_LOAD_OP_CLEAR, .storeOp=VK_ATTACHMENT_STORE_OP_STORE,
        .initialLayout=VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL,
        .finalLayout=VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL };
    VkAttachmentReference depth={0,VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL};
    VkSubpassDescription sub={ .pipelineBindPoint=VK_PIPELINE_BIND_POINT_GRAPHICS,
        .pDepthStencilAttachment=&depth };
    VkRenderPassCreateInfo pass={ .sType=VK_STRUCTURE_TYPE_RENDER_PASS_CREATE_INFO,
        .attachmentCount=1, .pAttachments=&attachment, .subpassCount=1, .pSubpasses=&sub };
    VCHECK(vkCreateRenderPass(vk.device,&pass,NULL,&sun.pass));
    VkShaderModuleCreateInfo shader={ .sType=VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO,
        .codeSize=sizeof sun_vert, .pCode=sun_vert };
    VCHECK(vkCreateShaderModule(vk.device,&shader,NULL,&sun.vs));
    shader.codeSize=sizeof sun_frag;
    shader.pCode=sun_frag;
    VCHECK(vkCreateShaderModule(vk.device,&shader,NULL,&sun.fs));
    VkPipelineShaderStageCreateInfo stages[]={
        { .sType=VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage=VK_SHADER_STAGE_VERTEX_BIT,
          .module=sun.vs, .pName="main" },
        { .sType=VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, .stage=VK_SHADER_STAGE_FRAGMENT_BIT,
          .module=sun.fs, .pName="main" }
    };
    // Same 40-byte vertices and model push constant, only position is read.
    VkPipelineVertexInputStateCreateInfo inputs=*info.pVertexInputState;
    inputs.vertexAttributeDescriptionCount=1;
    VkPipelineColorBlendStateCreateInfo blend={ .sType=VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO };
    info.pStages=stages;
    info.pVertexInputState=&inputs;
    info.pColorBlendState=&blend;
    info.renderPass=sun.pass;
    VCHECK(vkCreateGraphicsPipelines(vk.device,VK_NULL_HANDLE,1,&info,NULL,&sun.pipeline));
    return 1;
}

// The shader pair was compiled to SPIR-V from these Blood sources at export.
int32_t roina_shadow_open(int32_t edge,const uint8_t *vs,size_t nv,const uint8_t *fs,size_t nf) {
    if (!vk.device || vk.recording || !sun.pipeline || sun.depth.image ||
        !vs || !nv || !fs || !nf || edge<128 || edge>2048) return 0;
    sun.extent=(VkExtent2D){(uint32_t)edge,(uint32_t)edge};
    if (!v_image(&sun.depth,VK_FORMAT_D32_SFLOAT,VK_IMAGE_ASPECT_DEPTH_BIT,
                 VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT|VK_IMAGE_USAGE_SAMPLED_BIT,sun.extent) ||
        !v_buffer(&sun.params,128,VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT)) return 0;
    VkFramebufferCreateInfo frame={ .sType=VK_STRUCTURE_TYPE_FRAMEBUFFER_CREATE_INFO,
        .renderPass=sun.pass, .attachmentCount=1, .pAttachments=&sun.depth.view,
        .width=sun.extent.width, .height=sun.extent.height, .layers=1 };
    VCHECK(vkCreateFramebuffer(vk.device,&frame,NULL,&sun.target));
    VkSamplerCreateInfo sampler={ .sType=VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO,
        .magFilter=VK_FILTER_NEAREST, .minFilter=VK_FILTER_NEAREST,
        .addressModeU=VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
        .addressModeV=VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE,
        .addressModeW=VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE };
    VCHECK(vkCreateSampler(vk.device,&sampler,NULL,&sun.sampler));
    VkDescriptorBufferInfo params={sun.params.buffer,0,128};
    VkDescriptorImageInfo image={sun.sampler,sun.depth.view,VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL};
    VkWriteDescriptorSet writes[]={
        { .sType=VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet=vk.set, .dstBinding=2,
          .descriptorCount=1, .descriptorType=VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, .pBufferInfo=&params },
        { .sType=VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET, .dstSet=vk.set, .dstBinding=3,
          .descriptorCount=1, .descriptorType=VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, .pImageInfo=&image }
    };
    vkUpdateDescriptorSets(vk.device,2,writes,0,NULL);
    sun.ready=1;
    return 1;
}

int32_t roina_shadow_pass(const float *params,size_t n,const int32_t *ids,size_t count,
                          const float *models,size_t words) {
    if (!sun.ready || !params || n!=32 || count>MESH_LIMIT ||
        words!=16*count || (count && (!ids || !models))) return 0;
    for (size_t i=0; i<count; ++i)
        if (ids[i]<0 || ids[i]>=MESH_LIMIT || !host.mesh[ids[i]].count) return 0;
    if (!v_start()) return 0;
    memcpy(sun.params.mapped,params,128);
    const VkPipelineStageFlags tests=VK_PIPELINE_STAGE_EARLY_FRAGMENT_TESTS_BIT|VK_PIPELINE_STAGE_LATE_FRAGMENT_TESTS_BIT;
    const VkPipelineStageFlags sample=VK_PIPELINE_STAGE_FRAGMENT_SHADER_BIT;
    const VkImageLayout write=VK_IMAGE_LAYOUT_DEPTH_STENCIL_ATTACHMENT_OPTIMAL;
    const VkImageLayout read=VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL;
    VkPipelineStageFlags previous=sun.readable ? sample : VK_PIPELINE_STAGE_TOP_OF_PIPE_BIT;
    VkImageMemoryBarrier barrier={ .sType=VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER,
        .srcAccessMask=sun.readable ? VK_ACCESS_SHADER_READ_BIT : 0,
        .oldLayout=sun.readable ? read : VK_IMAGE_LAYOUT_UNDEFINED,
        .srcQueueFamilyIndex=VK_QUEUE_FAMILY_IGNORED, .dstQueueFamilyIndex=VK_QUEUE_FAMILY_IGNORED,
        .image=sun.depth.image, .subresourceRange={VK_IMAGE_ASPECT_DEPTH_BIT,0,1,0,1} };
    if (params[16]!=2.0f) {
        barrier.dstAccessMask=VK_ACCESS_DEPTH_STENCIL_ATTACHMENT_READ_BIT|VK_ACCESS_DEPTH_STENCIL_ATTACHMENT_WRITE_BIT;
        barrier.newLayout=write;
        vkCmdPipelineBarrier(vk.cmd,previous,tests,0,0,NULL,0,NULL,1,&barrier);
        VkClearValue clear={.depthStencil={1,0}};
        VkRect2D rect={{0,0},sun.extent};
        VkRenderPassBeginInfo pass={ .sType=VK_STRUCTURE_TYPE_RENDER_PASS_BEGIN_INFO,
            .renderPass=sun.pass, .framebuffer=sun.target, .renderArea=rect,
            .clearValueCount=1, .pClearValues=&clear };
        vkCmdBeginRenderPass(vk.cmd,&pass,VK_SUBPASS_CONTENTS_INLINE);
        VkViewport vp={0,0,(float)sun.extent.width,(float)sun.extent.height,0,1};
        vkCmdSetViewport(vk.cmd,0,1,&vp);
        vkCmdSetScissor(vk.cmd,0,1,&rect);
        vkCmdBindPipeline(vk.cmd,VK_PIPELINE_BIND_POINT_GRAPHICS,sun.pipeline);
        vkCmdBindDescriptorSets(vk.cmd,VK_PIPELINE_BIND_POINT_GRAPHICS,vk.layout,0,1,&vk.set,0,NULL);
        for (size_t i=0; i<count; ++i) v_emit(ids[i],models+16*i);
        vkCmdEndRenderPass(vk.cmd);
        previous=tests;
        barrier.srcAccessMask=VK_ACCESS_DEPTH_STENCIL_ATTACHMENT_WRITE_BIT;
        barrier.oldLayout=write;
    } else if (sun.readable) return 1;

    // Even a first frame with shadows disabled binds the sampler to the
    // colour pass. Establish its declared layout without drawing or clearing.
    barrier.dstAccessMask=VK_ACCESS_SHADER_READ_BIT;
    barrier.newLayout=read;
    vkCmdPipelineBarrier(vk.cmd,previous,sample,0,0,NULL,0,NULL,1,&barrier);
    sun.readable=1;
    return 1;
}
